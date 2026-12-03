// Preview the lil guy widget inside the Scripting app
import { Widget } from 'scripting'

async function main() {
  await Widget.preview({ family: 'systemSmall' })
  Script.exit()
}

main()
