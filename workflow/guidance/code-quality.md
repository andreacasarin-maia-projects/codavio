## Code quality guidance

- Tie changes to a required outcome and observable completion criteria; routine work needs only
  a sentence. Treat code as an ongoing liability: minimize maintained concepts, states, interfaces,
  dependencies, and execution paths rather than raw line count.
- Before hand-writing a common operation, look for the idiom in the project's language, standard
  library, platform, framework, or declared dependencies. Check the relevant version's docs,
  installed source, or a tested use when support or semantics are uncertain. A nearby workaround
  alone is weak precedent. Compose supported features where they fit; keep custom code for the
  remaining domain rule or evidenced limitation. Weigh integration and maintenance costs before
  adopting a package. Ground performance exceptions in task-relevant evidence.
- Organize by reasons to change: cohesive responsibilities, explicit ownership and dependencies,
  deliberate dependency direction, and one authoritative home per policy. When two callers must
  change together to keep a rule true, find the narrowest owner both can use. Extend it or move
  the rule there within scope. Similar expressions with independent contracts can stay local.
  Hide volatile decisions behind narrow interfaces. Favor local reasoning, visible side effects,
  straightforward control flow, precise names, and error semantics callers cannot accidentally ignore.
- Add guards, fallbacks, compatibility paths, wrappers, or abstractions only for required behavior
  or concrete risks. Trace inputs before adding a check. Rely on guarantees every supported path
  establishes and keep validation where unchecked input can enter. An additional check must catch
  a distinct failure, observe a meaningfully different state, or enable necessary recovery.
  Preserve supported contracts without inventing hypothetical consumers or environments. Avoid
  speculative flexibility, global state, pass-through layers, and mode flags joining distinct
  behaviors. Favor cohesive modules over fragmented micro-files; comments explain non-obvious intent.
- Inline single-use aliases for obvious expressions. Keep a name when it explains intent,
  preserves evaluation timing, or avoids repeated work.
- Treat tests as maintained code: behavior-focused, deterministic, readable, and close to their owner.
- Use approximately 500 human-authored lines as a responsibility-review trigger, not a size gate.
  When a change creates, materially grows, or adds a concern to such a file, inspect its cohesion,
  coupling, and navigation. Split only when stable responsibility boundaries reduce cognitive load
  and change blast radius. Generated, vendored, or cohesive declarative code may justify exceptions.
- For refactors over that scale, automate the mechanical work where practical and separate it from
  semantic edits. Judge large diffs by conceptual risk and reviewability; deletions and trustworthy
  generated changes need not carry the same cost as handwritten logic.
- Apply this guidance within approved scope and to code the change materially worsens, without
  drive-by cleanup or replacing repository conventions.
