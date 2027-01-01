interface AgendaDelegateSeatNoticeProps {
  text: string;
}

export function AgendaDelegateSeatNotice({ text }: AgendaDelegateSeatNoticeProps) {
  return (
    <div className="bg-muted/30 text-muted-foreground rounded-2xl border p-4 text-sm">{text}</div>
  );
}
