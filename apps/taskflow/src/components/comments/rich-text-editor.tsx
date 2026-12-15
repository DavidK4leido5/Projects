import {
  Bold,
  Code,
  Italic,
  Link2,
  List,
  ListChecks,
  ListOrdered,
  Quote,
  Strikethrough,
  Underline,
} from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef } from "react";
import type { Editor } from "@tiptap/core";
import Link from "@tiptap/extension-link";
import Mention from "@tiptap/extension-mention";
import Placeholder from "@tiptap/extension-placeholder";
import TaskItem from "@tiptap/extension-task-item";
import TaskList from "@tiptap/extension-task-list";
import UnderlineExtension from "@tiptap/extension-underline";
import { EditorContent, ReactRenderer, useEditor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import { Button } from "@/components/ui/button";
import { mentionIdsFromHtml } from "@/lib/collab-utils";
import { cn } from "@/lib/utils";
import type { Member } from "@/types/task";
import { MentionList, type MentionListHandle } from "./mention-list";

const EVERYONE_MENTION_ID = "everyone";
const EVERYONE_MEMBER: Member = {
  id: EVERYONE_MENTION_ID,
  name: "Everyone",
  email: "Notify all board members",
};

interface RichTextEditorProps {
  initialContent?: string;
  members: Member[];
  placeholder?: string;
  onChange: (html: string, plainText: string) => void;
  onSubmit?: () => void;
  onEscape?: () => void;
  onPasteFiles?: (files: File[]) => void;
  autoFocus?: boolean;
  className?: string;
  toolbarExtra?: ReactNode;
  ariaLabel?: string;
  onReady?: (editor: Editor) => void;
}

function ToolbarButton({
  label,
  active,
  disabled,
  onClick,
  children,
}: {
  label: string;
  active?: boolean;
  disabled?: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <Button
      type="button"
      variant={active ? "secondary" : "ghost"}
      size="icon-xs"
      aria-label={label}
      aria-pressed={active || undefined}
      title={label}
      disabled={disabled}
      onClick={onClick}
      className="text-muted-foreground aria-pressed:text-foreground"
    >
      {children}
    </Button>
  );
}

export function RichTextEditor({
  initialContent = "",
  members,
  placeholder = "Write a comment…",
  onChange,
  onSubmit,
  onEscape,
  onPasteFiles,
  autoFocus = false,
  className,
  toolbarExtra,
  ariaLabel = "Comment editor",
  onReady,
}: RichTextEditorProps) {
  const membersRef = useRef(members);
  const mentionedIdsRef = useRef<Set<string>>(new Set(mentionIdsFromHtml(initialContent)));
  const onChangeRef = useRef(onChange);
  const onSubmitRef = useRef(onSubmit);
  const onEscapeRef = useRef(onEscape);
  const onPasteFilesRef = useRef(onPasteFiles);
  const mentionComponentRef = useRef<ReactRenderer | null>(null);
  const mentionUnmountRef = useRef<(() => void) | null>(null);

  const editor = useEditor({
    immediatelyRender: true,
    shouldRerenderOnTransaction: true,
    extensions: [
      StarterKit.configure({
        link: false,
        underline: false,
        heading: { levels: [1, 2, 3] },
      }),
      Link.configure({
        openOnClick: false,
        autolink: true,
        HTMLAttributes: { rel: "noopener noreferrer", target: "_blank" },
      }),
      UnderlineExtension,
      TaskList,
      TaskItem.configure({ nested: true }),
      Placeholder.configure({
        placeholder,
        emptyEditorClass: "is-editor-empty",
      }),
      // The suggestion callbacks run after render, so reading the latest refs
      // here is safe; the React Compiler lint rule cannot see that boundary.
      // eslint-disable-next-line react-hooks/refs
      Mention.configure({
        HTMLAttributes: { class: "comment-mention" },
        suggestion: {
          char: "@",
          items: ({ query }) => {
            const mentioned = mentionedIdsRef.current;
            // @everyone already covers every board member; do not offer any
            // other mention once it is in the comment.
            if (mentioned.has(EVERYONE_MENTION_ID)) return [];
            const needle = query.trim().toLowerCase();
            const available = membersRef.current.filter((member) => !mentioned.has(member.id));
            const matches = available.filter((member) => {
              if (!needle) return true;
              return (
                member.name.toLowerCase().includes(needle) ||
                (member.email ?? "").toLowerCase().includes(needle)
              );
            });
            const everyoneMatches =
              !needle || "everyone".includes(needle) || "notify all board members".includes(needle);
            const options = everyoneMatches ? [EVERYONE_MEMBER, ...matches] : matches;
            return options.slice(0, 8);
          },
          command: ({ editor: currentEditor, range, props }) => {
            const member = props as unknown as Member;
            const mentioned = mentionedIdsRef.current;
            // Guard against stale suggestion state and repeated selection.
            if (mentioned.has(member.id)) return;
            currentEditor
              .chain()
              .focus()
              .insertContentAt(range, [
                {
                  type: "mention",
                  attrs: { id: member.id, label: member.name },
                },
                { type: "text", text: " " },
              ])
              .run();
            mentioned.add(member.id);
          },
          render: () => ({
            onStart: (props) => {
              const component = new ReactRenderer(MentionList, {
                props: { items: props.items, command: props.command },
                editor: props.editor,
              });
              mentionComponentRef.current = component;
              mentionUnmountRef.current = props.mount(component.element);
            },
            onUpdate: (props) => {
              mentionComponentRef.current?.updateProps({
                items: props.items,
                command: props.command,
              });
            },
            onKeyDown: (props) => {
              const instance = mentionComponentRef.current?.ref as
                MentionListHandle | null | undefined;
              return instance?.onKeyDown(props) ?? false;
            },
            onExit: () => {
              mentionUnmountRef.current?.();
              mentionUnmountRef.current = null;
              mentionComponentRef.current?.destroy();
              mentionComponentRef.current = null;
            },
          }),
        },
      }),
    ],
    content: initialContent,
    editorProps: {
      attributes: {
        class: "comment-rich",
        "aria-label": ariaLabel,
      },
    },
    onUpdate: ({ editor: currentEditor }) => {
      const html = currentEditor.getHTML();
      mentionedIdsRef.current = new Set(mentionIdsFromHtml(html));
      onChangeRef.current(html, currentEditor.getText());
    },
  });

  useEffect(() => {
    membersRef.current = members;
  }, [members]);

  useEffect(() => {
    onChangeRef.current = onChange;
    onSubmitRef.current = onSubmit;
    onEscapeRef.current = onEscape;
    onPasteFilesRef.current = onPasteFiles;
  }, [onChange, onEscape, onPasteFiles, onSubmit]);

  useEffect(() => {
    if (editor) onReady?.(editor);
  }, [editor, onReady]);

  useEffect(() => {
    if (!editor || !autoFocus) return;
    const timer = window.setTimeout(() => editor.commands.focus("end"), 30);
    return () => window.clearTimeout(timer);
  }, [editor, autoFocus]);

  function setLink() {
    if (!editor) return;
    const previous = editor.getAttributes("link").href as string | undefined;
    const url = window.prompt("Link URL", previous ?? "https://");
    if (url === null) return;
    if (!url.trim()) {
      editor.chain().focus().extendMarkRange("link").unsetLink().run();
      return;
    }
    editor.chain().focus().extendMarkRange("link").setLink({ href: url.trim() }).run();
  }

  function handleKeyDown(event: React.KeyboardEvent<HTMLDivElement>) {
    const target = event.target as HTMLElement | null;
    if (!target?.closest(".tiptap")) return;
    if (event.key === "Escape") {
      onEscapeRef.current?.();
      return;
    }
    if (
      event.key === "Enter" &&
      !event.shiftKey &&
      !event.nativeEvent.isComposing &&
      onSubmitRef.current
    ) {
      event.preventDefault();
      onSubmitRef.current();
    }
  }

  function handlePaste(event: React.ClipboardEvent<HTMLDivElement>) {
    const files = Array.from(event.clipboardData.files);
    if (files.length === 0) return;
    event.preventDefault();
    onPasteFilesRef.current?.(files);
  }

  if (!editor) {
    return <div className="min-h-[72px] rounded-lg border border-border/70 bg-background" />;
  }

  return (
    <div
      className={cn(
        "comment-editor overflow-hidden rounded-lg border border-border/70 bg-background focus-within:border-ring/60 focus-within:ring-2 focus-within:ring-ring/20",
        className,
      )}
      onKeyDown={handleKeyDown}
      onPaste={handlePaste}
    >
      <EditorContent editor={editor} />
      <div className="flex flex-wrap items-center gap-0.5 border-t border-border/60 px-1.5 py-1">
        <EditorToolbar editor={editor} onSetLink={setLink} />
        {toolbarExtra ? (
          <div className="ml-auto flex items-center gap-0.5">{toolbarExtra}</div>
        ) : null}
      </div>
    </div>
  );
}

function EditorToolbar({ editor, onSetLink }: { editor: Editor; onSetLink: () => void }) {
  return (
    <>
      <ToolbarButton
        label="Bold"
        active={editor.isActive("bold")}
        onClick={() => editor.chain().focus().toggleBold().run()}
      >
        <Bold />
      </ToolbarButton>
      <ToolbarButton
        label="Italic"
        active={editor.isActive("italic")}
        onClick={() => editor.chain().focus().toggleItalic().run()}
      >
        <Italic />
      </ToolbarButton>
      <ToolbarButton
        label="Underline"
        active={editor.isActive("underline")}
        onClick={() => editor.chain().focus().toggleUnderline().run()}
      >
        <Underline />
      </ToolbarButton>
      <ToolbarButton
        label="Strikethrough"
        active={editor.isActive("strike")}
        onClick={() => editor.chain().focus().toggleStrike().run()}
      >
        <Strikethrough />
      </ToolbarButton>
      <ToolbarButton
        label="Inline code"
        active={editor.isActive("code")}
        onClick={() => editor.chain().focus().toggleCode().run()}
      >
        <Code />
      </ToolbarButton>
      <ToolbarButton label="Link" active={editor.isActive("link")} onClick={onSetLink}>
        <Link2 />
      </ToolbarButton>
      <ToolbarButton
        label="Bulleted list"
        active={editor.isActive("bulletList")}
        onClick={() => editor.chain().focus().toggleBulletList().run()}
      >
        <List />
      </ToolbarButton>
      <ToolbarButton
        label="Numbered list"
        active={editor.isActive("orderedList")}
        onClick={() => editor.chain().focus().toggleOrderedList().run()}
      >
        <ListOrdered />
      </ToolbarButton>
      <ToolbarButton
        label="Checklist"
        active={editor.isActive("taskList")}
        onClick={() => editor.chain().focus().toggleTaskList().run()}
      >
        <ListChecks />
      </ToolbarButton>
      <ToolbarButton
        label="Quote"
        active={editor.isActive("blockquote")}
        onClick={() => editor.chain().focus().toggleBlockquote().run()}
      >
        <Quote />
      </ToolbarButton>
    </>
  );
}
