const fs = require('fs');
const vm = require('vm');

function fail(message) {
  console.error('validate-media-set-key.js: ' + message);
  process.exit(1);
}

const source = fs.readFileSync('src/app/static/app.js', 'utf8');
const start = source.indexOf('function mediaSetNormalizeBase');
const end = source.indexOf('function resetMediaSetIndex', start);
if (start < 0 || end < 0 || end <= start) fail('Could not locate media-set helper block in app.js.');

const context = { articleGroup: a => a.group || 'alt.test' };
vm.createContext(context);
vm.runInContext(source.slice(start, end), context);

const make = (filename, from='Alice <poster@example.com>', group='alt.test', kind='image', subject='') => ({
  group, from, subject, media: { filename, kind }
});
const key = (...args) => context.mediaSetKey(make(...args));

const positiveGroups = [
  ['Vacation_001.jpg', 'Vacation_002.jpg', 'Vacation_003.jpg'],
  ['Vacation001.jpg', 'Vacation002.jpg', 'Vacation003.jpg'],
  ['Vacation(01).jpg', 'Vacation(02).jpg', 'Vacation(03).jpg'],
  ['Vacation [01].jpg', 'Vacation [02].jpg', 'Vacation [03].jpg'],
  ['Vacation_01_of_25.jpg', 'Vacation-2of25.jpg', 'Vacation 03 of 25.jpg'],
  ['Vacation [01/25].jpg', 'Vacation (02 of 25).jpg', 'Vacation {03/25}.jpg'],
  ['Family-Trip_001.jpg', 'Family.Trip (002).jpg', 'Family Trip [003].jpg'],
  ['Vacation - Image 007.jpg', 'Vacation_img008.jpg', 'Vacation photo 009.jpg'],
  ['VacationImage007.jpg', 'VacationImg008.jpg', 'VacationPhoto009.jpg'],
];

for (const files of positiveGroups) {
  const keys = files.map(f => key(f));
  if (!keys[0] || new Set(keys).size !== 1) {
    fail('Expected one set key for: ' + files.join(' | ') + ' -> ' + keys.join(' | '));
  }
}

const senderA = key('Vacation_001.jpg', 'Alice <poster@example.com>');
const senderB = key('Vacation_002.jpg', '"Alice Smith" <poster@example.com>');
if (!senderA || senderA !== senderB) fail('Canonical poster identity did not merge display-name variants.');

const subjectA = context.mediaSetKey(make('001.jpg', 'Alice <poster@example.com>', 'alt.test', 'image', 'My Set [1/20] "001.jpg" yEnc'));
const subjectB = context.mediaSetKey(make('002.jpg', 'Alice <poster@example.com>', 'alt.test', 'image', 'My Set [2/20] "002.jpg" yEnc'));
if (!subjectA || subjectA !== subjectB) fail('Subject index/total fallback did not group numeric-only filenames.');

if (key('Vacation_2024.jpg') || key('Vacation2024.jpg')) fail('Bare year-like suffix was incorrectly treated as sequence evidence.');
if (key('Vacation.jpg')) fail('Unsequenced filename was incorrectly grouped.');
if (key('Vacation_001.jpg', 'Bob <other@example.com>') === senderA) fail('Different posters were merged.');
if (key('Vacation_001.jpg', 'Alice <poster@example.com>', 'alt.other') === senderA) fail('Different newsgroups were merged.');
if (key('Vacation_001.jpg', 'Alice <poster@example.com>', 'alt.test', 'video') === senderA) fail('Different media kinds were merged.');

const album = (name, n) => make(`Poster_00${n}.jpg`, undefined, undefined, 'image', `${name} [${n}/3] "Poster_00${n}.jpg" yEnc (1/2)`);
if (context.mediaSetKey(album('Album Aurora', 1)) === context.mediaSetKey(album('Album Boreal', 1))) fail('Explicitly different albums with identical image filenames were merged.');
if (key('IMG_0011.jpg') || key('IMG_0011.jpg', undefined, undefined, 'image', '"IMG_0011.jpg" yEnc (11/20)')) fail('Camera counters require genuine album evidence.');

context.state = {mediaSetIndexBuckets: new Map()};
context.articleKey = a => a.message_id;
context.perfRecord = () => {};
context.performance = performance;
vm.runInContext(source.slice(end, source.indexOf('function mediaSetTitle', end)), context);
const item = (a, n) => ({a: {...a, article: n, message_id: `fixture-${n}`, complete: true}, index: n});
context.resetMediaSetIndex();
const valid = [1, 2, 3].map(n => item(album('Album Aurora', n), n));
context.state.articles = valid.map(({ a }) => a);
if (context.buildMediaSets(valid).groups.length !== 1) fail('A genuine three-photo album did not qualify.');
const repost = item(album('Album Aurora', 1), 4);
context.state.articles.push(repost.a);
const repeated = context.appendMediaSetIndex([repost]);
if (!repeated.promoted || repeated.groups.length) fail('A repeated slot did not invalidate the ambiguous album.');
const ambiguous = [1, 2, 3].map(n => item(make('Sample_001.jpg'), n));
context.state.articles = ambiguous.map(({ a }) => a);
if (context.buildMediaSets(ambiguous).groups.length) fail('Different posts of the same ordinal qualified as an album.');

const dupVideo = [1, 2, 3].map(n => item(make('Clip_001.mp4', 'Alice <poster@example.com>', 'alt.test', 'video'), n));
context.state.articles = dupVideo.map(({ a }) => a);
if (context.buildMediaSets(dupVideo).groups.length) fail('Duplicate video ordinals qualified as a video set.');

context.resetMediaSetIndex();
const orderedAlbum = [1, 2, 3].map(n => item(album('Album Boreal', n), n));
const reversedAlbum = [...orderedAlbum].reverse();
context.state.articles = reversedAlbum.map(({ a }) => a);
const builtReversed = context.buildMediaSets(reversedAlbum);
const titleFn = source.slice(source.indexOf('function mediaSetTitle('), source.indexOf('function liveMediaSetItem('));
vm.runInContext(titleFn, context);
if (builtReversed.groups.length !== 1 || context.mediaSetTitle(builtReversed.groups[0]) !== 'Album Boreal') {
  fail('mediaSetTitle did not select stable sequence base independent of member order.');
}

console.log('validate-media-set-key.js: PASS');
