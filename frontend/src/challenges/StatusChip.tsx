import { STATUS_LABEL, STATUS_STYLE, submissionStatus, type Submission } from './types';

export default function StatusChip({ submission }: { submission: Submission | null | undefined }) {
  const status = submissionStatus(submission);
  return <span className={`inline-block whitespace-nowrap rounded-full px-2.5 py-1 text-xs font-semibold ${STATUS_STYLE[status]}`}>{STATUS_LABEL[status]}</span>;
}
