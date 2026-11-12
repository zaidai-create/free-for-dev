export default function Loading() {
  return (
    <div aria-busy="true" aria-label="Loading" className="animate-pulse">
      <div className="ledger-rule mb-8 pb-5">
        <div className="h-8 w-56 rounded-md bg-sunken" />
        <div className="mt-2 h-5 w-96 max-w-full rounded-md bg-sunken" />
      </div>
      <div className="h-28 rounded-card border border-line bg-surface" />
      <div className="mt-10 h-64 rounded-card border border-line bg-surface" />
    </div>
  );
}
