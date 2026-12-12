import { Link } from 'react-router-dom';
import { TempleArt } from '../components/TempleArt';

export default function NotFound() {
  return (
    <div className="grid items-center gap-8 py-10 md:grid-cols-2">
      <div>
        <h1 className="text-4xl">This path doesn’t lead anywhere</h1>
        <p className="mt-3 text-lg text-muted">The page may have moved. Search for a temple or head back home.</p>
        <div className="mt-6 flex gap-2">
          <Link to="/" className="btn-primary">Go home</Link>
          <Link to="/explore" className="btn-outline">Explore temples</Link>
        </div>
      </div>
      <TempleArt style="hill" seed={4} className="aspect-[5/3] w-full rounded-2xl" />
    </div>
  );
}
