export function NumberCardSkeleton() {
  return (
    <div className="glass h-full rounded-[22px] p-3.5">
      <div className="flex items-center justify-between">
        <span className="skeleton h-4 w-14 rounded-full" />
        <span className="skeleton h-3 w-10 rounded-full" />
      </div>
      <span className="skeleton mt-4 block h-5 w-full rounded-md" />
      <div className="hairline my-3" />
      <span className="skeleton block h-4 w-20 rounded-md" />
      <span className="skeleton mt-3 block h-8 w-full rounded-full" />
    </div>
  );
}
