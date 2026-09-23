import Link from "next/link";

export default function Nav() {
  return (
    <div className="container nav">
      <Link href="/" className="brand">Parallel Twin</Link>
      <Link href="/creator/apply" className="pill">Founding creators</Link>
    </div>
  );
}
