import PortalShell from '../components/PortalShell';
import ChallengeManager from '../../challenges/ChallengeManager';

/** Mentors set challenges for the mentees paired with them and grade the work. */
export default function MentorChallenges() {
  return (
    <PortalShell role="mentor" title="Challenges" subtitle="Set challenges for your mentees and grade their work. A mentee graduates once every challenge is passed.">
      <ChallengeManager listPath="/challenges/mentor" emptyText="You have not set any challenges yet. Each one goes to all the mentees paired with you." />
    </PortalShell>
  );
}
