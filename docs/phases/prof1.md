# Round prof1: a profile is cut at 2000 characters, not 600

The owner's word of 2026-12-14: "yes, raise the limit".

## The case

The owner's cm4 runs give the bot Toby the profile `profiles-cm4/Toby.md`, the same text the cloud batch's VMs use. It has three paragraphs and 1188 characters below its title.

`profileText` (`src/brain/memory/markdown.ts`) cut every profile at `MAX_PROFILE_CHARS = 600` (since 2026-11-22). The agent saw only the first paragraph and the start of the second, up to "your own fate if thi... (cut at 600 characters)". Lost were:
- the rest of the sentence on humour;
- the third paragraph: don't narrate every step, don't open lines with "I am", and its examples.

## The change

`MAX_PROFILE_CHARS = 2000`. The profile is read whole wherever it is read: the owner's `profile.md`, `BRAIN_PROFILES_DIR` / `profiles/<Name>.md`, and `_default.md`.

The shipped profiles are all under 600 characters, so nothing changes for them. The texts that name the limit now say 2000:
- `profiles/README.md`
- `profiles/_default.md`'s comment
- `cloud/profiles/README.md`
- the guide's `extending.md` and `tasks-and-chat.md`
- `profileTemplate` (from the constant)

The test of the cut writes `MAX_PROFILE_CHARS / 2` words of five characters and checks the cut against the constant.

**Model-facing:** a longer profile is more text in every context and in every call of the voice. Only profiles longer than 600 characters change, and that is the owner's purpose. No eval was run for it.

## Checks

- `npx tsc --noEmit -p .` is clean.
- The 63 test files that name a profile, plus `guide.test.ts` and `setupSkill.test.ts`: 594 of 594 pass.
- `shippedProfile("Toby")` with `BRAIN_PROFILES_DIR=profiles-cm4` returns 1188 characters, the whole text, where it returned 627 before.

## Open

- The cloud batch of 2026-12-14 (24 VMs) ran with the line before prof1, its profile cut at 600. The PC's cm4 runs after prof1 read it whole, so the two are not the same setup there.
