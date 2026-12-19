# Course progress

The cumulative integration branch is `review/tasks-1-13` on the fork.
It contains tasks 1–13 plus fixes required to run them together. The individual
upstream PRs remain scoped to their respective tasks.

| Task | Upstream PR |
| --- | --- |
| 1 | https://github.com/JonathanZouari/ANagaria/pull/12 |
| 2 | https://github.com/JonathanZouari/ANagaria/pull/13 |
| 3 | https://github.com/JonathanZouari/ANagaria/pull/14 |
| 4 | https://github.com/JonathanZouari/ANagaria/pull/15 |
| 5 | https://github.com/JonathanZouari/ANagaria/pull/16 |
| 6 | https://github.com/JonathanZouari/ANagaria/pull/17 |
| 7 | https://github.com/JonathanZouari/ANagaria/pull/20 |
| 8 | https://github.com/JonathanZouari/ANagaria/pull/21 |
| 9 | https://github.com/JonathanZouari/ANagaria/pull/22 |
| 10 | https://github.com/JonathanZouari/ANagaria/pull/23 |
| 11 | https://github.com/JonathanZouari/ANagaria/pull/24 |

## Continuing with task 14

1. Fetch the fork and upstream dev. Check whether upstream dev has incorporated
   any submitted work before merging it into the integration branch.
2. Start the next task branch from the latest integration commit. Inspect
   TASKS.md and the existing implementation first.
3. Test the task and the integrated application. Merge the verified task into
   the integration branch and push both branches to the fork.
4. For an upstream task PR, check its diff against the requested base. If
   earlier tasks are still unmerged, coordinate the dependency base or prepare
   a scoped branch once the prerequisites are available. Avoid rewriting
   existing submitted branches without coordination.

## Integration validation

Backend and frontend unit tests passed during integration. The designer,
lighting, door comparison and catalog comparison were checked in Chrome.
Task 12 was checked at 375px in Chrome. Physical iPhone AR and live AI credentials still require separate verification.

Task 13 reports the difference between physical panel area and the existing front-area pricing basis. Pricing remains unchanged pending a business decision. Cut lists require carpenter review.

## Tasks 14–18

- Task 14: https://github.com/JonathanZouari/ANagaria/pull/29
- Task 15: order board with status counts and inclusive local-date filtering.
- Tasks 16–18 are submitted together as course infrastructure.
  Alembic manages schema versions, Playwright exercises the order journey in CI,
  and frontend Hebrew strings live in `frontend/js/strings.he.js`.

The cumulative infrastructure branch includes tasks 1–15. Existing production
databases must be backed up and explicitly adopted before the first migration.
See the migration instructions in README.md.
