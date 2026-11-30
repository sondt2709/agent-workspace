// The project instructions file and its limit (openspec project-instructions) for the desktop. This
// module imports no runtime code of @aw/schema: the desktop renderer imports it, and @aw/schema
// reads file URLs at load. A test checks the values against @aw/schema.

/** The longest body of the project instructions, in characters. */
export const INSTRUCTIONS_LIMIT = 6_000;

/** The knowledge path of the instructions file of a project. */
export function instructionsPath(project: string): string {
  return `projects/${project}/rules/instructions.md`;
}
