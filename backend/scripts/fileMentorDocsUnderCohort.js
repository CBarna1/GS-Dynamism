/**
 * One-off: mentor documents shared with "all my mentees" before they were filed under
 * a cohort (cohort_id null, folder 'none'). Each is moved to the cohort of the mentor's
 * current mentees, so admins see it and ending the cohort removes it.
 *
 *   node scripts/fileMentorDocsUnderCohort.js           # shows what it would do
 *   node scripts/fileMentorDocsUnderCohort.js --apply   # does it
 *
 * Safe to re-run: documents already filed are not touched.
 */
const fs = require('fs');
const path = require('path');
const { mentorCohort } = require('../lib/documents');
const { filePath, folderFor } = require('../lib/portalFiles');

async function fileMentorDocs(models, { apply = false, log = console.log } = {}) {
  const docs = await models.PortalDocument.findAll({ where: { owner_role: 'mentor', mentee_id: null, cohort_id: null } });
  const result = { moved: 0, left: 0 };
  for (const doc of docs) {
    const cohort = doc.mentor_id ? await mentorCohort(models, doc.mentor_id) : null;
    if (!cohort) {
      result.left += 1;
      log(`Left as is: document ${doc.id} "${doc.title}" (the mentor has no current mentees)`);
      continue;
    }
    log(`${apply ? 'Moved' : 'Would move'}: document ${doc.id} "${doc.title}" to Cohort ${cohort.number}`);
    result.moved += 1;
    if (!apply) continue;
    const from = filePath(doc.stored_name, null);
    const to = filePath(doc.stored_name, cohort.number);
    if (fs.existsSync(from)) {
      await fs.promises.mkdir(path.dirname(to), { recursive: true });
      await fs.promises.rename(from, to);
    } else {
      log(`  (its file was already missing)`);
    }
    await doc.update({ cohort_id: cohort.id, file_folder: folderFor(cohort.number) });
  }
  log(`${apply ? 'Done' : 'Nothing changed (add --apply to do it)'}: ${result.moved} to file under a cohort, ${result.left} left as is.`);
  return result;
}

module.exports = { fileMentorDocs };

if (require.main === module) {
  const models = require('../models');
  fileMentorDocs(models, { apply: process.argv.includes('--apply') })
    .then(() => process.exit(0))
    .catch((err) => {
      console.error('❌ Failed:', err.message);
      process.exit(1);
    });
}
