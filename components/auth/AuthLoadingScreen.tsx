export function AuthLoadingScreen() {
  return (
    <div className="fui-chroma-grid relative flex min-h-screen w-full items-center justify-center p-4">
      <div className="fui-grunge-overlay" aria-hidden="true" />
      <div className="fui-grain-layer" aria-hidden="true" />
      <div className="fui-zone relative z-10 flex items-center gap-3 px-5 py-3 font-mono text-[10px] tracking-[0.22em] text-[#3cc9e8]">
        <span className="h-2 w-2 rounded-full bg-[#3cc9e8] animate-fui-pulse" />
        <span>VERIFYING CLEARANCE TOKEN...</span>
      </div>
    </div>
  );
}
