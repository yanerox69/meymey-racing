"use client";

import { useEffect } from "react";

/** Si el juego se cae, dice por qué: con una captura de esta pantalla basta para encontrar el fallo. */
export default function GameError({ error }: { error: unknown }) {
  useEffect(() => { console.error("El juego se cayó", error); }, [error]);
  return (
    <main role="alert" className="grid min-h-dvh place-content-center justify-items-center gap-4 bg-[#5cc8f5] p-6 text-center text-xl font-bold text-[#3a2a5a]">
      <p>The game stopped. Reload the page; if it still fails, try Chrome.</p>
      <button type="button" className="min-h-12 rounded-2xl bg-[#ffd23f] px-5 font-extrabold" onClick={() => location.reload()}>Reload</button>
      <p translate="no" className="max-w-full break-words text-sm font-medium">{String(error).slice(0, 300)}</p>
    </main>
  );
}
