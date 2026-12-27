export function Brand() {
  return (
    <div className="brand">
      <svg width="35" height="35" viewBox="0 0 36 36" aria-hidden="true" className="text-primary">
        <path d="M2 28V17L13 6v11L2 28Zm11 2V19L25 7h9L13 30Z" fill="currentColor" />
        <path d="M24 30V20l10-10v10Z" fill="currentColor" />
      </svg>
      Meu Financeiro
    </div>
  )
}

export function Engraving() {
  return (
    <svg className="engraving" viewBox="0 0 212 170" preserveAspectRatio="none" aria-hidden="true">
      {Array.from({ length: 39 }, (_, i) => (
        <path key={i}
          d={`M${24 + i * 3} -14 C${172 + i * 3} ${24 + i}, ${4 + i * 2} ${132 - i * 2.6}, 236 ${145 - i * 1.45}`}
          strokeOpacity={0.22 + i * 0.019} />
      ))}
    </svg>
  )
}
