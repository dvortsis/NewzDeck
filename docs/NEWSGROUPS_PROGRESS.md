# Newsgroups work log

One entry per step. Codes such as T1 point to [the review](NEWSGROUPS_REVIEW.md).

## Starting numbers

Measured December 2, 2026 with `release/windows/benchmark-newsgroups.py`. All 48 release checks passed.

| Check | Start |
| --- | --- |
| Decode, 1 image at a time | 42 MB/s |
| Decode, 6 at once | 10 MB/s |
| Decode, 16 at once | 9 MB/s |
| First page, 40 ms delay | 268 ms |
| 300-header page | 98 ms |
| 2,000-header page | 299 ms |
| Page after a dropped connection | Error 400 |
| Index save, room left | 90 ms |
| Index save, 64 MB limit reached | 0.7 to 5.4 s |
| Save one found name | 138 ms |

## Steps

| Step | Result | Surprise | Next |
| --- | --- | --- | --- |
| 0 Safe start | Saved the working copy. Added the test provider, benchmark and one-command release checks | Encryption and compression are not in the test provider yet. Gauges move into the steps that use them | 1.1 |
