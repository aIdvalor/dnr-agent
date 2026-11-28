import TryCase from './try';

export const metadata = {
  title: 'Try your case · DNR Agent v2',
  description: 'Enter synthetic case facts and see what the deterministic DNR policy decides, rule by rule. Runs in your browser; no model, nothing sent.',
};

export default function Page() {
  return <TryCase />;
}
