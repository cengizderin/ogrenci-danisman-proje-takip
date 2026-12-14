import { label } from '../labels.js';

export default function StatusBadge({ map, value }) {
  const { text, tone } = label(map, value);
  return <span className={`badge badge-${tone}`}>{text}</span>;
}
