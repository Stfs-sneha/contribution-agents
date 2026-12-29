/** Links only to secure addresses. Anything else is shown as plain text. */
export function ExternalLink({ href, className, children }: { href: string; className?: string; children: React.ReactNode }) {
  if (!/^https:\/\//.test(href)) return <span className={className}>{children}</span>;
  return <a href={href} target="_blank" rel="noreferrer" className={className}>{children}</a>;
}
