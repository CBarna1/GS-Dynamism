/** Every application-form answer, question by question, for admins. */
import { answerRows, type StoredAnswers } from '../../utils/applicationForm';

export default function ApplicationAnswers({ answers }: { answers: StoredAnswers }) {
  return (
    <dl className="grid gap-3 text-sm">
      {answerRows(answers).map(([question, answer]) => (
        <div key={question}>
          <dt className="text-xs text-gray-500">{question}</dt>
          <dd className="whitespace-pre-line text-gray-800">{answer}</dd>
        </div>
      ))}
    </dl>
  );
}
