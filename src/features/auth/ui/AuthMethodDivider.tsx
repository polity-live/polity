export function AuthMethodDivider({ label }: { label: string }) {
  return (
    <div className="text-muted-foreground before:border-border after:border-border my-4 flex items-center justify-center gap-3 text-center text-xs font-medium before:flex-1 before:border-t after:flex-1 after:border-t">
      {label}
    </div>
  );
}
