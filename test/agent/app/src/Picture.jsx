const colours = { city: '#7a9e9f', road: '#c97b63', cargo: '#8d86c9', child: '#d9b44a' };

/** A drawing that stands in for the photo. */
export default function Picture({ name }) {
  return (
    <svg className="picture" data-picture={name} viewBox="0 0 200 120" role="img" aria-label={`A ${name} bike`}>
      <rect width="200" height="120" fill={colours[name]} />
      <circle cx="60" cy="78" r="24" fill="none" stroke="#fff" strokeWidth="5" />
      <circle cx="140" cy="78" r="24" fill="none" stroke="#fff" strokeWidth="5" />
      <path d="M60 78 L88 44 L124 44 L140 78 M88 44 L100 78 L60 78 M100 78 L124 44" fill="none" stroke="#fff" strokeWidth="5" />
    </svg>
  );
}
