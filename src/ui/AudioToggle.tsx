interface Props {
  muted: boolean;
  onToggle: () => void;
}

export default function AudioToggle({ muted, onToggle }: Props) {
  return (
    <button className="btn-ghost small btn-sound" aria-pressed={muted} onClick={onToggle}>
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M3 9h4l5-4v14l-5-4H3z" />
        {muted ? <path d="m16 9 5 6m0-6-5 6" /> : <path d="M16 9a4 4 0 0 1 0 6m3-9a8 8 0 0 1 0 12" />}
      </svg>
      静音
    </button>
  );
}
