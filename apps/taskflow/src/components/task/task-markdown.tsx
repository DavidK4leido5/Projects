import ReactMarkdown, { defaultUrlTransform, type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { ExternalLink } from "lucide-react";
import { Skeleton } from "@/components/ui/skeleton";
import { useAttachmentUrl } from "@/hooks/use-collab";
import { ATTACHMENT_REF_PREFIX, parseAttachmentMarkdownRef } from "@/lib/markdown";
import { cn } from "@/lib/utils";

const MarkdownImage: NonNullable<Components["img"]> = ({ src, alt, title }) => {
  const rawSrc = typeof src === "string" ? src : undefined;
  const storagePath = parseAttachmentMarkdownRef(rawSrc);
  const { url, isLoading } = useAttachmentUrl(storagePath);

  if (storagePath) {
    if (isLoading) {
      return <Skeleton className="my-3 h-48 w-full rounded-lg" />;
    }
    if (!url) {
      return (
        <span
          role="img"
          aria-label={alt ?? "Image unavailable"}
          className="my-3 flex min-h-24 items-center justify-center rounded-lg border border-dashed border-border/70 bg-muted/30 px-4 py-6 text-center text-[11px] text-muted-foreground"
        >
          Image unavailable
        </span>
      );
    }
    return (
      <img
        src={url}
        alt={alt ?? ""}
        title={title}
        loading="lazy"
        decoding="async"
        className="my-3 max-h-[560px] w-auto max-w-full rounded-lg border border-border/60 bg-muted/20 object-contain shadow-xs"
      />
    );
  }

  if (!rawSrc) return null;

  return (
    <img
      src={rawSrc}
      alt={alt ?? ""}
      title={title}
      loading="lazy"
      decoding="async"
      referrerPolicy="no-referrer"
      className="my-3 max-h-[560px] w-auto max-w-full rounded-lg border border-border/60 bg-muted/20 object-contain shadow-xs"
    />
  );
};

const components: Components = {
  h1: ({ children }) => (
    <h2 className="mt-5 mb-2 text-[17px] font-semibold tracking-tight first:mt-0">{children}</h2>
  ),
  h2: ({ children }) => (
    <h3 className="mt-5 mb-2 text-[15px] font-semibold tracking-tight first:mt-0">{children}</h3>
  ),
  h3: ({ children }) => (
    <h4 className="mt-4 mb-1.5 text-[13px] font-semibold tracking-tight first:mt-0">{children}</h4>
  ),
  h4: ({ children }) => (
    <h5 className="mt-3 mb-1 text-[13px] font-semibold first:mt-0">{children}</h5>
  ),
  p: ({ children }) => (
    <p className="my-2 text-[13px] leading-relaxed text-foreground/90 first:mt-0 last:mb-0">
      {children}
    </p>
  ),
  a: ({ href, children }) => (
    <a
      href={href}
      target="_blank"
      rel="noreferrer noopener"
      className="inline-flex items-center gap-0.5 font-medium text-foreground underline decoration-foreground/25 underline-offset-2 transition-colors hover:decoration-foreground"
    >
      {children}
      <ExternalLink className="size-2.5 opacity-50" aria-hidden="true" />
    </a>
  ),
  ul: ({ children }) => (
    <ul className="my-2 list-disc space-y-1 pl-5 text-[13px] leading-relaxed text-foreground/90">
      {children}
    </ul>
  ),
  ol: ({ children }) => (
    <ol className="my-2 list-decimal space-y-1 pl-5 text-[13px] leading-relaxed text-foreground/90">
      {children}
    </ol>
  ),
  li: ({ children }) => <li className="pl-0.5">{children}</li>,
  blockquote: ({ children }) => (
    <blockquote className="my-3 border-l-2 border-border pl-3 text-[13px] leading-relaxed text-muted-foreground italic">
      {children}
    </blockquote>
  ),
  code: ({ children, className }) => (
    <code
      className={cn(
        "rounded bg-muted px-1 py-0.5 font-mono text-[11px] text-foreground",
        className,
      )}
    >
      {children}
    </code>
  ),
  pre: ({ children }) => (
    <pre className="my-3 overflow-x-auto rounded-lg border border-border/70 bg-muted/50 p-3 font-mono text-[11px] leading-relaxed">
      {children}
    </pre>
  ),
  hr: () => <hr className="my-5 border-border/70" />,
  table: ({ children }) => (
    <div className="my-3 overflow-x-auto">
      <table className="w-full border-collapse text-left text-[12px]">{children}</table>
    </div>
  ),
  th: ({ children }) => (
    <th className="border-b border-border/70 px-2 py-1.5 font-semibold text-foreground">
      {children}
    </th>
  ),
  td: ({ children }) => (
    <td className="border-b border-border/50 px-2 py-1.5 align-top text-foreground/85">
      {children}
    </td>
  ),
  img: MarkdownImage,
  input: ({ type, checked, disabled }) => {
    if (type !== "checkbox") return null;
    return (
      <input
        type="checkbox"
        checked={checked}
        disabled={disabled}
        className="mr-1.5 align-middle"
      />
    );
  },
};

/** GitHub-flavored Markdown, with private task images resolved to signed URLs. */
export function TaskMarkdown({ content, className }: { content: string; className?: string }) {
  return (
    <div className={cn("min-w-0 break-words", className)}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={components}
        urlTransform={(url) =>
          url.startsWith(ATTACHMENT_REF_PREFIX) ? url : defaultUrlTransform(url)
        }
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
