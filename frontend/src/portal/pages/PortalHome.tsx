import { useContext } from 'react';
import { Link, Navigate } from 'react-router-dom';
import { AuthContext } from '../../context/AuthContext';
import { siteUrl } from '../hosts';

const choices = [
  {
    to: '/mentee/login',
    title: "I'm a mentee",
    subtitle: 'See your mentor, track your progress and send messages.',
  },
  {
    to: '/mentor/login',
    title: "I'm a mentor",
    subtitle: 'See your mentees, set challenges and send messages.',
  },
  {
    to: '/supervisor/login',
    title: "I'm a supervisor",
    subtitle: 'Follow your mentees\' challenges and report to the team.',
  },
];

/** learn.guidingstarszm.com/ — pick the mentee or mentor portal. */
export default function PortalHome() {
  const context = useContext(AuthContext);
  if (!context || context.isLoading) return null;

  // Already signed in: go straight to the right dashboard
  const role = context.token ? context.role?.toLowerCase() : null;
  if (role === 'mentor') return <Navigate to="/mentor/portal" replace />;
  if (role === 'mentee') return <Navigate to="/mentee/dashboard" replace />;
  if (role === 'supervisor') return <Navigate to="/supervisor/portal" replace />;

  return (
    <div
      className="min-h-screen flex items-center justify-center p-4"
      style={{
        backgroundImage: 'linear-gradient(rgba(0, 0, 0, 0.4), rgba(0, 0, 0, 0.4)), url("/img/corporate image 3.jpeg")',
        backgroundAttachment: 'fixed',
        backgroundSize: 'cover',
        backgroundPosition: 'center',
      }}
    >
      <div className="max-w-2xl w-full">
        <div className="text-center mb-8">
          <a href={siteUrl('/home')} className="inline-block hover:opacity-80 transition-opacity">
            <img src="/img/HORIZONTAL.png" alt="Guiding Stars" className="h-24 mx-auto mb-4" />
          </a>
          <h1 className="text-4xl font-bold text-white mb-2">Guiding Stars Portal</h1>
          <p className="text-white/80">Choose how you take part in the programme</p>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          {choices.map((c) => (
            <Link
              key={c.to}
              to={c.to}
              className="block bg-white rounded-2xl shadow-2xl p-8 text-center border-2 border-transparent hover:border-orange-400 transition"
            >
              <h2 className="text-2xl font-bold text-gray-800 mb-2">{c.title}</h2>
              <p className="text-gray-600 mb-6">{c.subtitle}</p>
              <span
                className="inline-block px-6 py-2.5 rounded-lg font-semibold text-white"
                style={{ background: 'linear-gradient(135deg, #FF9148, #E8722E)' }}
              >
                Sign in
              </span>
            </Link>
          ))}
        </div>

        <p className="text-center mt-8">
          <a href={siteUrl('/home')} className="text-white/80 hover:text-white">
            Back to website
          </a>
        </p>
      </div>
    </div>
  );
}
