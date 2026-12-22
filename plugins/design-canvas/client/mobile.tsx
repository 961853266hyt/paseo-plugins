import type { PluginTheme } from "@getpaseo/plugin";
import { useTranslation } from "@getpaseo/plugin/client";
import { HtmlFrame, type HtmlFrameHandle, useToast } from "@getpaseo/plugin/client/ui";
import { type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { KeyboardAvoidingView, Platform, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { type Anchor, type Comment, isOpen } from "../shared/design";
import { commentsPrompt } from "../shared/prompts";
import type { DesignSummary, DesignView } from "../shared/rpc";
import { fromRuntimeSchema, type Picked, type Pin, PROTOCOL_MARK, type RuntimeCommand } from "../shared/runtime-protocol";
import { overrides } from "../shared/tweaks";
import { messages, type TextKey } from "./i18n";
import type { Handoff } from "./open";
import { buildSrcdoc } from "./runtime";

/** What the phone view needs from the host: the panel's RPCs and the agent. */
export interface MobileApi {
  listDesigns(): Promise<{ designs: DesignSummary[]; version: string }>;
  getDesign(slug: string): Promise<DesignView>;
  getDesignVersion(slug: string): Promise<string>;
  addComment(slug: string, body: string, anchor: Anchor): Promise<Comment>;
  updateComment(slug: string, id: string, patch: { status?: Comment["status"] }): Promise<Comment>;
  deleteComment(slug: string, id: string): Promise<void>;
  markSent(slug: string, ids: string[]): Promise<void>;
  sendToAgent(text: string): Promise<unknown>;
}

/** Whether this host can run a design on a phone: Paseo 0.20 added HtmlFrame. */
export const canRunOnPhone = typeof HtmlFrame !== "undefined";

type Mode = "preview" | "comment";
type Sheet = { kind: "new"; boardId: string; picked: Picked } | { kind: "comment"; id: string } | { kind: "list" } | null;
type Colors = PluginTheme["colors"];
type TFn = (key: TextKey, values?: Record<string, string>) => string;

const POLL_MS = 2000;

/**
 * The canvas on a phone: one artboard at a time, fitted to the width and scrolled inside its frame.
 * Preview clicks through the prototype; Comment picks an element and pins a comment on it. Comments
 * are sent to the agent like on the desktop canvas.
 */
export function MobileCanvas({
  api,
  theme,
  agentBusy,
  initialSlug,
  onSlugChange,
  takeHandoff,
  listenHandoff,
}: {
  api: MobileApi;
  theme: PluginTheme;
  agentBusy: boolean;
  initialSlug: string | null;
  onSlugChange(slug: string): void;
  /** What the home screen or a new design asked this panel to show. */
  takeHandoff(): Handoff | undefined;
  listenHandoff(listener: (handoff: Handoff) => void): () => void;
}) {
  const { t } = useTranslation(messages);
  const toast = useToast();
  const colors = theme.colors;
  const [designs, setDesigns] = useState<DesignSummary[] | null>(null);
  const [slug, setSlug] = useState<string | null>(initialSlug);
  const [design, setDesign] = useState<DesignView | null>(null);
  const [boardId, setBoardId] = useState<string | null>(null);
  const [mode, setMode] = useState<Mode>("preview");
  const [sheet, setSheet] = useState<Sheet>(null);
  const [showResolved, setShowResolved] = useState(false);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const frame = useRef<HtmlFrameHandle | null>(null);
  const versions = useRef({ list: "", design: "" });
  // A design the agent is about to create: the first slug not in this list is shown when it appears.
  const expecting = useRef<Set<string> | null>(null);

  const followHandoff = useCallback((handoff: Handoff | undefined) => {
    if (handoff?.kind === "design") setSlug(handoff.slug);
    else if (handoff?.kind === "new") expecting.current = new Set(handoff.known);
  }, []);

  useEffect(() => {
    followHandoff(takeHandoff());
    return listenHandoff(followHandoff);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [followHandoff]);

  const fail = useCallback((error: unknown) => toast.error(t("error", { error: error instanceof Error ? error.message : String(error) })), [toast, t]);

  const loadList = useCallback(async () => {
    const list = await api.listDesigns();
    if (list.version === versions.current.list) return;
    versions.current.list = list.version;
    setDesigns(list.designs);
    const known = expecting.current;
    const created = known ? list.designs.find((d) => !known.has(d.slug)) : undefined;
    if (created) {
      expecting.current = null;
      setSlug(created.slug);
      return;
    }
    setSlug((current) => (current && list.designs.some((d) => d.slug === current) ? current : (list.designs[0]?.slug ?? null)));
  }, [api]);

  const loadDesign = useCallback(
    async (which: string) => {
      const view = await api.getDesign(which);
      versions.current.design = view.version;
      setDesign(view);
      setBoardId((current) => (current && view.artboards.some((board) => board.id === current) ? current : (view.artboards[0]?.id ?? null)));
    },
    [api],
  );

  useEffect(() => {
    loadList().catch(fail);
  }, [loadList, fail]);

  useEffect(() => {
    if (!slug) return;
    onSlugChange(slug);
    setDesign(null);
    setSheet(null);
    versions.current.design = "";
    loadDesign(slug).catch(fail);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, loadDesign, fail]);

  // Follow the agent: the list and the open design are polled; a comment being written holds reloads.
  const holding = sheet?.kind === "new";
  useEffect(() => {
    let tick = 0;
    let busy = false;
    const timer = setInterval(() => {
      if (busy) return;
      busy = true;
      void (async () => {
        try {
          if (tick++ % 3 === 0) await loadList();
          if (slug && !holding && (await api.getDesignVersion(slug)) !== versions.current.design) await loadDesign(slug);
        } catch {
          // Retried on the next tick.
        } finally {
          busy = false;
        }
      })();
    }, POLL_MS);
    return () => clearInterval(timer);
  }, [api, slug, holding, loadList, loadDesign]);

  const board = design?.artboards.find((candidate) => candidate.id === boardId) ?? null;
  const comments = design?.comments ?? [];
  const pending = comments.filter((comment) => comment.status === "pending");
  const openCount = comments.filter(isOpen).length;
  const scale = board && size.width > 0 ? Math.min(1, size.width / board.width) : 1;
  const frameHeight = board && size.height > 0 ? Math.max(1, Math.round(board.height ? Math.min(board.height, size.height / scale) : size.height / scale)) : 0;
  const srcdoc = useMemo(() => (board?.html ? buildSrcdoc(board.html) : null), [board?.html]);

  const post = useCallback((command: RuntimeCommand) => frame.current?.postMessage({ ...command, mark: PROTOCOL_MARK }), []);

  const selectedId = sheet?.kind === "comment" ? sheet.id : null;
  const pins = useMemo<Pin[]>(
    () =>
      comments
        .filter((comment) => comment.anchor.artboardId === boardId && (showResolved || isOpen(comment)))
        .map((comment) => ({
          id: comment.id,
          number: comment.number,
          status: comment.status,
          ...(comment.anchor.dcId ? { dcId: comment.anchor.dcId } : {}),
          path: comment.anchor.path,
          rect: comment.anchor.rect,
        })),
    [comments, boardId, showResolved],
  );

  const sync = useCallback(() => {
    post({ type: "mode", mode });
    post({ type: "zoom", zoom: scale });
    post({ type: "pins", pins, selectedId });
    post({ type: "tweaks", vars: overrides(design?.manifest?.tweaks ?? [], design?.tweakValues ?? {}) });
  }, [post, mode, scale, pins, selectedId, design]);

  useEffect(sync, [sync]);
  useEffect(() => {
    if (sheet?.kind !== "new") post({ type: "clear-selection" });
  }, [sheet, post]);

  const onMessage = useCallback(
    (raw: unknown) => {
      const parsed = fromRuntimeSchema.safeParse(raw);
      if (!parsed.success || !board) return;
      const message = parsed.data;
      if (message.type === "ready") sync();
      else if (message.type === "pick") setSheet({ kind: "new", boardId: board.id, picked: message.picked });
      else if (message.type === "pin") setSheet({ kind: "comment", id: message.id });
      else if (message.type === "navigate") {
        const next = design?.artboards.find((candidate) => candidate.file === message.file);
        if (next) setBoardId(next.id);
        else toast.show(t("noSuchPage", { file: message.file }));
      }
    },
    [board, design, sync, toast, t],
  );

  async function addComment(body: string) {
    if (!slug || sheet?.kind !== "new") return;
    try {
      await api.addComment(slug, body, { artboardId: sheet.boardId, ...sheet.picked });
      setSheet(null);
      await loadDesign(slug);
    } catch (error) {
      fail(error);
    }
  }

  async function change(id: string, action: "resolve" | "reopen" | "delete") {
    if (!slug) return;
    try {
      if (action === "delete") await api.deleteComment(slug, id);
      else await api.updateComment(slug, id, { status: action === "resolve" ? "resolved" : "pending" });
      setSheet(null);
      await loadDesign(slug);
    } catch (error) {
      fail(error);
    }
  }

  async function send() {
    if (!slug || pending.length === 0) return;
    try {
      await api.sendToAgent(commentsPrompt(slug, design?.manifest ?? null, pending));
      await api.markSent(slug, pending.map((comment) => comment.id));
      toast.show(t("sent", { count: pending.length }));
      setSheet(null);
      await loadDesign(slug);
    } catch (error) {
      fail(error);
    }
  }

  function showComment(comment: Comment) {
    if (!isOpen(comment)) setShowResolved(true);
    setBoardId(comment.anchor.artboardId);
    setMode("comment");
    setSheet({ kind: "comment", id: comment.id });
  }

  if (designs && designs.length === 0) {
    return (
      <View style={{ flex: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.surface0 }}>
        <Text style={{ color: colors.foregroundMuted, fontSize: 15 }}>{t("emptyTitle")}</Text>
      </View>
    );
  }

  const opened = sheet?.kind === "comment" ? comments.find((comment) => comment.id === sheet.id) ?? null : null;

  return (
    <KeyboardAvoidingView style={{ flex: 1, backgroundColor: colors.surface0 }} behavior={Platform.OS === "ios" ? "padding" : undefined}>
      <View style={{ borderBottomWidth: 1, borderBottomColor: colors.border, paddingVertical: 6, gap: 6 }}>
        {designs && designs.length > 1 ? (
          <Chips colors={colors} items={designs.map((d) => ({ id: d.slug, label: d.title }))} selected={slug} onSelect={setSlug} />
        ) : null}
        <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 8, gap: 6 }}>
          <Segment<Mode> colors={colors} value={mode} onChange={setMode} options={[["preview", t("toolPreview")], ["comment", t("commentMode")]]} />
          <View style={{ flex: 1 }} />
          <Button colors={colors} label={openCount ? `${t("comments")} ${openCount}` : t("comments")} onPress={() => setSheet({ kind: "list" })} />
        </View>
        {design && design.artboards.length > 1 ? (
          <Chips colors={colors} items={design.artboards.map((a) => ({ id: a.id, label: a.title }))} selected={boardId} onSelect={setBoardId} />
        ) : null}
      </View>
      <View
        style={{ flex: 1, overflow: "hidden", backgroundColor: colors.surface1 }}
        onLayout={(event) => setSize({ width: event.nativeEvent.layout.width, height: event.nativeEvent.layout.height })}
      >
        {design?.error ? <Notice colors={colors} text={design.error} /> : null}
        {board && !srcdoc ? <Notice colors={colors} text={t("pageMissing")} /> : null}
        {board && srcdoc && frameHeight > 0 ? (
          <View style={{ width: board.width * scale, height: frameHeight * scale, alignSelf: "center", overflow: "hidden" }}>
            <View style={{ position: "absolute", left: 0, top: 0, width: board.width, height: frameHeight, transform: [{ scale }], transformOrigin: "0 0" }}>
              <HtmlFrame
                key={`${board.id}:${board.version}`}
                ref={frame}
                html={srcdoc}
                autoHeight={false}
                height={frameHeight}
                scrollEnabled
                onMessage={onMessage}
                testID="design-canvas-mobile-frame"
              />
            </View>
          </View>
        ) : null}
      </View>
      {sheet?.kind === "new" ? (
        <Composer colors={colors} t={t} onCancel={() => setSheet(null)} onSubmit={addComment} />
      ) : null}
      {opened ? <CommentSheet colors={colors} t={t} comment={opened} onClose={() => setSheet(null)} onChange={(action) => void change(opened.id, action)} /> : null}
      {sheet?.kind === "list" ? (
        <ListSheet
          colors={colors}
          t={t}
          comments={comments}
          showResolved={showResolved}
          onToggleResolved={() => setShowResolved((on) => !on)}
          agentBusy={agentBusy}
          onSend={() => void send()}
          onOpen={showComment}
          onClose={() => setSheet(null)}
        />
      ) : null}
    </KeyboardAvoidingView>
  );
}

function Chips({ colors, items, selected, onSelect }: { colors: Colors; items: Array<{ id: string; label: string }>; selected: string | null; onSelect(id: string): void }) {
  return (
    <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ paddingHorizontal: 8, gap: 6 }}>
      {items.map((item) => {
        const on = item.id === selected;
        return (
          <Pressable
            key={item.id}
            onPress={() => onSelect(item.id)}
            style={{ paddingHorizontal: 10, paddingVertical: 5, borderRadius: 14, backgroundColor: on ? colors.surface2 : "transparent", borderWidth: 1, borderColor: on ? colors.surface2 : colors.border }}
          >
            <Text numberOfLines={1} style={{ color: on ? colors.foreground : colors.foregroundMuted, fontSize: 13, maxWidth: 200 }}>
              {item.label}
            </Text>
          </Pressable>
        );
      })}
    </ScrollView>
  );
}

function Segment<V extends string>({ colors, value, onChange, options }: { colors: Colors; value: V; onChange(value: V): void; options: Array<[V, string]> }) {
  return (
    <View style={{ flexDirection: "row", borderRadius: 8, backgroundColor: colors.surface1, padding: 2 }}>
      {options.map(([option, label]) => (
        <Pressable
          key={option}
          accessibilityRole="button"
          accessibilityState={{ selected: option === value }}
          onPress={() => onChange(option)}
          style={{ paddingHorizontal: 12, paddingVertical: 5, borderRadius: 6, backgroundColor: option === value ? colors.surface0 : "transparent" }}
        >
          <Text style={{ color: option === value ? colors.foreground : colors.foregroundMuted, fontSize: 13 }}>{label}</Text>
        </Pressable>
      ))}
    </View>
  );
}

function Button({ colors, label, onPress, primary, disabled }: { colors: Colors; label: string; onPress(): void; primary?: boolean; disabled?: boolean }) {
  return (
    <Pressable
      accessibilityRole="button"
      disabled={disabled}
      onPress={onPress}
      style={{
        paddingHorizontal: 12,
        paddingVertical: 7,
        borderRadius: 8,
        backgroundColor: primary ? colors.accent : colors.surface1,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      <Text style={{ color: primary ? colors.accentForeground : colors.foreground, fontSize: 13 }}>{label}</Text>
    </Pressable>
  );
}

function Notice({ colors, text }: { colors: Colors; text: string }) {
  return <Text style={{ color: colors.foregroundMuted, padding: 16 }}>{text}</Text>;
}

function SheetFrame({ colors, children }: { colors: Colors; children: ReactNode }) {
  return (
    <View
      style={{
        borderTopWidth: 1,
        borderTopColor: colors.border,
        backgroundColor: colors.surface0,
        padding: 12,
        gap: 10,
        maxHeight: "60%",
      }}
    >
      {children}
    </View>
  );
}

function Composer({ colors, t, onCancel, onSubmit }: { colors: Colors; t: TFn; onCancel(): void; onSubmit(body: string): Promise<void> }) {
  const [body, setBody] = useState("");
  const [busy, setBusy] = useState(false);
  const text = body.trim();
  return (
    <SheetFrame colors={colors}>
      <TextInput
        autoFocus
        multiline
        value={body}
        onChangeText={setBody}
        placeholder={t("commentPlaceholder")}
        placeholderTextColor={colors.foregroundMuted}
        style={{ minHeight: 64, maxHeight: 160, color: colors.foreground, fontSize: 15, textAlignVertical: "top" }}
      />
      <View style={{ flexDirection: "row", justifyContent: "flex-end", gap: 8 }}>
        <Button colors={colors} label={t("cancel")} onPress={onCancel} />
        <Button
          colors={colors}
          primary
          disabled={!text || busy}
          label={t("addComment")}
          onPress={() => {
            setBusy(true);
            void onSubmit(text).finally(() => setBusy(false));
          }}
        />
      </View>
    </SheetFrame>
  );
}

function CommentSheet({ colors, t, comment, onClose, onChange }: { colors: Colors; t: TFn; comment: Comment; onClose(): void; onChange(action: "resolve" | "reopen" | "delete"): void }) {
  return (
    <SheetFrame colors={colors}>
      <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>
        #{comment.number} · {t(`status_${comment.status}`)}
      </Text>
      <ScrollView style={{ flexGrow: 0 }}>
        <Text style={{ color: colors.foreground, fontSize: 15 }}>{comment.body}</Text>
        {comment.resolution ? <Text style={{ color: colors.foregroundMuted, fontSize: 13, marginTop: 8 }}>{comment.resolution}</Text> : null}
      </ScrollView>
      <View style={{ flexDirection: "row", gap: 8 }}>
        {comment.status === "pending" ? <Button colors={colors} label={t("delete")} onPress={() => onChange("delete")} /> : null}
        <View style={{ flex: 1 }} />
        {comment.status === "resolved" ? (
          <Button colors={colors} label={t("reopen")} onPress={() => onChange("reopen")} />
        ) : (
          <Button colors={colors} label={t("resolve")} onPress={() => onChange("resolve")} />
        )}
        <Button colors={colors} label={t("close")} onPress={onClose} />
      </View>
    </SheetFrame>
  );
}

function ListSheet({
  colors,
  t,
  comments,
  showResolved,
  onToggleResolved,
  agentBusy,
  onSend,
  onOpen,
  onClose,
}: {
  colors: Colors;
  t: TFn;
  comments: Comment[];
  showResolved: boolean;
  onToggleResolved(): void;
  agentBusy: boolean;
  onSend(): void;
  onOpen(comment: Comment): void;
  onClose(): void;
}) {
  const pendingCount = comments.filter((comment) => comment.status === "pending").length;
  const sections: Array<[Comment["status"], string]> = [
    ["pending", t("sectionPending")],
    ["sent", t("sectionSent")],
    ...(showResolved ? ([["resolved", t("sectionResolved")]] as Array<[Comment["status"], string]>) : []),
  ];
  return (
    <SheetFrame colors={colors}>
      <ScrollView style={{ flexGrow: 0 }} contentContainerStyle={{ gap: 12 }}>
        {sections.map(([status, title]) => {
          const rows = comments.filter((comment) => comment.status === status);
          if (rows.length === 0) return null;
          return (
            <View key={status} style={{ gap: 6 }}>
              <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>{title}</Text>
              {rows.map((comment) => (
                <Pressable key={comment.id} onPress={() => onOpen(comment)} style={{ flexDirection: "row", gap: 8, paddingVertical: 4 }}>
                  <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>#{comment.number}</Text>
                  <Text numberOfLines={2} style={{ flex: 1, color: colors.foreground, fontSize: 14 }}>
                    {comment.body}
                  </Text>
                </Pressable>
              ))}
            </View>
          );
        })}
      </ScrollView>
      <View style={{ flexDirection: "row", alignItems: "center", gap: 8 }}>
        <Pressable accessibilityRole="checkbox" accessibilityState={{ checked: showResolved }} onPress={onToggleResolved}>
          <Text style={{ color: colors.foregroundMuted, fontSize: 13 }}>
            {showResolved ? "☑" : "☐"} {t("showResolved")}
          </Text>
        </Pressable>
        <View style={{ flex: 1 }} />
        <Button colors={colors} label={t("close")} onPress={onClose} />
        <Button
          colors={colors}
          primary
          disabled={pendingCount === 0 || agentBusy}
          label={pendingCount ? t("sendComments", { count: String(pendingCount) }) : t("sendNone")}
          onPress={onSend}
        />
      </View>
      {agentBusy && pendingCount ? <Text style={{ color: colors.foregroundMuted, fontSize: 12 }}>{t("agentBusy")}</Text> : null}
    </SheetFrame>
  );
}
