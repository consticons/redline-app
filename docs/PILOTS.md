# Pilot customers

How we find out whether Redline reads real plans. The pilot customers are played, the plans are real and public.

## Three sets of plans

| Set | What | Who may see it |
|---|---|---|
| Open | 4 real plans: gas station, boiler house, compressed air and propane, a scan | everybody, also for building |
| DEXPI | 22 files, 11 different drawings, by the DEXPI association, [CC BY 4.0](https://gitlab.com/dexpi/TrainingTestCases) | everybody, also for building |
| Secret | 10 real plans: buildings, water, waste water, fuel, gas, three scans | only the thread that checks |

The secret set exists so that nobody builds towards the test. Only results and kinds of faults of it are told, no files and no names of plans.

The plans are not in this repository: except for DEXPI, the rights belong to those who drew them. They lie in the project folder `redline-testplaene/`, with their sources.

## Measuring

```
node tests/pilots/test.mjs                                              checks the tool itself
node tests/pilots/run.mjs --plans <folder> --reader app|new --out report.md
```

`app` is the path a file takes in the app (`app/files/understand.js`, which picks one of two readers), `new` is the reader in `src/read/` on its own. The pilot customers get `app`. The folder needs `soll.json`, the answers, taken from the picture by a person.

What counts:

- **Machines**: found if the printed tag is right, or if something was found in the right place. Type and tag count on their own.
- **Connections**: from machine to machine in the direction of flow, past valves and branches. IN and OUT stand for what lies outside the sheet.
- **Invented**: machines and connections that are not on the plan.
- **Corrections**: how many things somebody would have to change by hand until everything is right. This is the number to look at.
- **Failure as expected**: a few questions per plan, such as "does everything stop without this tank?". An answer only counts if most connections of the machine were read correctly, otherwise it would be luck.

A plan is *good* from 90 %, *needs work* from 60 % and *useless* below. 100 % minus corrections per machine and connection.

Not measured yet: the types of valves, pipe sizes, and whether the 3D view looks right. The last one is looked at by hand.
