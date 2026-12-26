/**
 * A control that names what it acts on: the visible action word, then its object, as one accessible
 * name ("Start: Straight line graphs"). Spread onto a link or button in place of children. A hidden
 * suffix span is not used because it is laid out as a block, which puts a stray space before the colon.
 * The name starts with the visible word, so speech input ("click Start") still finds the control.
 */
export function named(action: string, of: string | number) {
  return { "aria-label": `${action}: ${of}`, children: action };
}
