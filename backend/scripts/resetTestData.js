// backend/scripts/resetTestData.js
// Clean start before Cohort 7, the first real cohort on the site.
//
//   node scripts/resetTestData.js                      shows what is there, deletes nothing
//   node scripts/resetTestData.js --confirm            deletes mentees and cohort test data
//   node scripts/resetTestData.js --confirm --mentors  also deletes mentors and mentor applications
//
// Deletes: every mentee, mentee login, match, message, progress entry,
// Round 2 document (and its uploaded file), interview and reminder, and every
// cohort except Cohort 7. Never touches admin accounts, panelists or website
// content (blog, team, testimonials, graduation photos, page text).
// Permanent: there is no backup. All in one transaction, so a failure changes nothing.

const { sequelize, ...models } = require('../models/index');
const { countTestData, resetTestData } = require('../lib/resetTestData');

async function main() {
  const confirm = process.argv.includes('--confirm');
  const includeMentors = process.argv.includes('--mentors');
  try {
    const before = await countTestData({ sequelize, ...models });
    const { mentorNames, ...counts } = before;
    console.log('Currently in the database:', counts);
    console.log(`Mentors (${mentorNames.length}):${mentorNames.length ? '\n  ' + mentorNames.join('\n  ') : ' none'}`);

    if (!confirm) {
      console.log('\nNothing was deleted. To delete mentees, matches, messages, progress,');
      console.log('Round 2 documents, interviews and every cohort except Cohort 7:');
      console.log('  node scripts/resetTestData.js --confirm');
      console.log('To also delete the mentors listed above and all mentor applications:');
      console.log('  node scripts/resetTestData.js --confirm --mentors');
      return;
    }

    await resetTestData({ sequelize, ...models }, { includeMentors });
    const { mentorNames: left, ...after } = await countTestData({ sequelize, ...models });
    console.log('\nAfter:', after);
    console.log(`\n✅ Done.${includeMentors ? '' : ' Mentors were kept.'} Admin accounts and website content were not touched.`);
  } catch (error) {
    console.error('❌ Reset failed; nothing was changed:', error.message);
    process.exitCode = 1;
  } finally {
    await sequelize.close();
  }
}

main();
