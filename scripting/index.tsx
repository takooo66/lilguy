// Preview the lil guy widget inside the Scripting app,
// then refresh the Home Screen (user) widgets so they pick up changes
import { Widget } from 'scripting'

async function main() {
  await Widget.preview({ family: 'systemSmall' })
  await Widget.reloadUserWidgets()
  Script.exit()
}

main()
