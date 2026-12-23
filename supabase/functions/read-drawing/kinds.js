// The machines Redline knows, in words for the model: what the symbol looks like
// and which connections it has. The names of the ports are those of
// src/scene/types.js, only the tank's "front" is called "bottom" here.
export const KINDS = {
  pump: ['Pump: a circle with a triangle in it', { in: 'inlet', out: 'outlet' }],
  compressor: ['Compressor or blower: a circle with two lines that come closer together', { in: 'inlet', out: 'outlet' }],
  tank: ['Tank, drum or vessel standing upright, without a stirrer or trays', { top: 'top', left: 'left side', right: 'right side', gas: 'right side, high up, for gas', bottom: 'bottom' }],
  hdrum: ['Drum lying on its side, for example a reflux drum', { top: 'top', bot: 'bottom' }],
  bullets: ['Row of long pressure vessels for storing gas', { in: 'inlet' }],
  reactor: ['Reactor or fermenter: a vessel with a stirrer or a jacket', { feed: 'main feed', dose: 'second feed', air: 'gas in at the bottom', drain: 'product out', vent: 'gas out at the top', ji: 'jacket in', jo: 'jacket out' }],
  column: ['Column: a tall, slim vessel, often with trays', { feed: 'feed', vap: 'vapour out at the top', reflux: 'reflux in', boil: 'vapour from the reboiler in', bot: 'bottom out' }],
  hx: ['Plate heat exchanger, or any other heat exchanger that is not round', { hi: 'first side in', ho: 'first side out', ci: 'second side in', co: 'second side out' }],
  stx: ['Shell and tube heat exchanger, condenser or reboiler, often a circle with a zigzag line', { st: 'shell, one end', sb: 'shell, other end', ti: 'tubes in', to: 'tubes out' }],
  chiller: ['Chiller: a machine that makes cold water', { chi: 'chilled water in', cho: 'chilled water out', cwi: 'cooling water in', cwo: 'cooling water out' }],
  tower: ['Cooling tower, with a fan on top', { hot: 'warm water in', cold: 'cold water out' }],
  racks: ['Server hall or server racks', { in: 'cold water in', out: 'warm water out' }],
  filter: ['Filter: a box with a dashed line in it', { in: 'inlet', out: 'outlet' }],
  centrifuge: ['Centrifuge or separator with a rotating drum', { in: 'inlet', out: 'outlet' }],
  dryer: ['Gas dryer', { in: 'inlet', out: 'outlet' }],
  demin: ['Water treatment', { out: 'outlet' }],
  stack: ['Electrolyser stack', { power: 'power in', lye: 'lye in', h2: 'hydrogen out', o2: 'oxygen out' }],
  transformer: ['Transformer or rectifier', { out: 'power out' }],
  generic: ['Any other machine, or a symbol you do not recognise', { left: 'left side', right: 'right side', top: 'top' }],
};
// How a port is written in a drawing graph.
export const portIn = (type, name) => (type === 'tank' && name === 'bottom' ? { port: 'front', port2: 'bot' } : { port: name });
