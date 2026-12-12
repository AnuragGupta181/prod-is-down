export function Icon({ name, size = 20 }: { name: string; size?: number }) {
  const mask = `url("/icons8/${name}.png") center / contain no-repeat`;
  return <span className="game-icon" aria-hidden="true" style={{
    width: size, height: size, mask, WebkitMask: mask, backgroundColor: 'currentColor',
    display: 'inline-block', flexShrink: 0, verticalAlign: 'middle',
  }} />;
}
