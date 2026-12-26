// What a plant can be made of. Reading, 3D, failures and the editor all use this
// one list. It says what a thing is and how it is connected, never how it looks:
// shapes belong to the 3D part.
//
//   kind    equipment, valve, fitting, instrument, junction or connector
//   ports   the usual connections: id -> [role, circuit]. An item may have more or
//           other ones, what stands in the plant counts. Ports of different
//           circuits never exchange their fluid (the two sides of a heat exchanger).
//   letters what its tag usually starts with
//   dexpi   class names in DEXPI files
//   old     type in the drawing graph of version 1, see bridge.js
const through = { in: ['in', 1], out: ['out', 1] }, two = { a: ['any', 1], b: ['any', 1] };
const store = { in: ['in', 1], out: ['out', 1], vent: ['out', 1], drain: ['out', 1] };
const sides = { in1: ['in', 1], out1: ['out', 1], in2: ['in', 2], out2: ['out', 2] };
const E = (label, letters, ports, old, dexpi = []) => ({ kind: 'equipment', label, letters, ports, old, dexpi });
const V = (label, dexpi = [], ports = two) => ({ kind: 'valve', label, ports, dexpi });
const F = (label, dexpi = [], ports = two) => ({ kind: 'fitting', label, ports, dexpi });

export const CATALOG = {
  // --- moving a fluid ---
  'pump': E('Pump', ['P'], through, 'pump', ['CentrifugalPump', 'Pump', 'CustomPump']),
  'pump-displacement': E('Displacement pump', ['P'], through, 'pump', ['ReciprocatingPump', 'RotaryPump']),
  'pump-vacuum': E('Vacuum pump', ['P', 'VP'], through, 'compressor', ['EjectorPump']),
  'compressor': E('Compressor', ['K', 'C', 'V'], through, 'compressor', ['Compressor', 'CentrifugalCompressor', 'AxialCompressor', 'ReciprocatingCompressor', 'RotaryCompressor', 'CustomCompressor']),
  'blower': E('Blower or fan', ['K', 'B', 'V'], through, 'compressor', ['Blower', 'CentrifugalBlower', 'AxialBlower', 'CustomBlower', 'Fan', 'AxialFan', 'RadialFan', 'CustomFan']),
  'ejector': E('Ejector', ['J', 'X'], { motive: ['in', 1], suction: ['in', 1], out: ['out', 1] }, 'generic'),
  'conveyor': E('Conveyor', ['H'], through, 'generic', ['Conveyor']),
  // --- keeping ---
  'tank': E('Tank', ['T', 'TK', 'B'], store, 'tank', ['Tank']),
  'vessel': E('Vessel, upright', ['V', 'D', 'B'], store, 'tank', ['PressureVessel', 'Vessel']),
  'drum': E('Vessel, lying', ['V', 'D', 'B'], store, 'hdrum'),
  'sphere': E('Spherical tank', ['T'], store, 'tank'),
  'gas-storage': E('Gas storage', ['T'], store, 'bullets'),
  'silo': E('Silo', ['T', 'S'], store, 'tank', ['Silo']),
  // --- heat ---
  'exchanger': E('Heat exchanger', ['E', 'W', 'H', 'HX'], sides, 'stx', ['HeatExchanger', 'TubularHeatExchanger', 'SpiralHeatExchanger', 'CustomHeatExchanger']),
  'exchanger-plate': E('Plate heat exchanger', ['E', 'W', 'H', 'HX'], sides, 'hx', ['PlateHeatExchanger']),
  'exchanger-air': E('Air cooler', ['E', 'A', 'W'], through, 'filter', ['AirCoolingSystem']),
  'heater-electric': E('Electric heater', ['E', 'H'], through, 'filter', ['ElectricHeater']),
  'furnace': E('Fired heater', ['F', 'H'], { in: ['in', 1], out: ['out', 1], fuel: ['in', 2], flue: ['out', 2] }, 'hx', ['Furnace']),
  'boiler': E('Boiler', ['B', 'H'], { in: ['in', 1], out: ['out', 1], fuel: ['in', 2], flue: ['out', 2], blowdown: ['out', 1] }, 'hx', ['Boiler', 'SteamGenerator']),
  'cooling-tower': E('Cooling tower', ['CT'], through, 'tower', ['CoolingTower']),
  'chiller': E('Chiller', ['CH'], sides, 'chiller'),
  'evaporator': E('Evaporator', ['E', 'V'], { in: ['in', 1], out: ['out', 1], vapour: ['out', 1], in2: ['in', 2], out2: ['out', 2] }, 'hx'),
  // --- changing it ---
  'reactor': E('Reactor or stirred vessel', ['R'], { in: ['in', 1], out: ['out', 1], vent: ['out', 1], in2: ['in', 2], out2: ['out', 2] }, 'reactor', ['Agitator']),
  'column': E('Column', ['C', 'K', 'T'], { in: ['in', 1], top: ['out', 1], bottom: ['out', 1], reflux: ['in', 1], boil: ['in', 1] }, 'column', ['ProcessColumn']),
  'scrubber': E('Scrubber or absorber', ['C', 'K'], { gasIn: ['in', 1], gasOut: ['out', 1], in: ['in', 1], out: ['out', 1] }, 'column'),
  'mixer': E('Mixer', ['M', 'R'], { in: ['in', 1], in2: ['in', 1], out: ['out', 1] }, 'generic', ['Mixer', 'StaticMixer', 'Kneader', 'RotaryMixer', 'CustomMixer']),
  'separator': E('Separator', ['V', 'S', 'D'], { in: ['in', 1], light: ['out', 1], heavy: ['out', 1] }, 'generic', ['Separator', 'GravitationalSeparator', 'MechanicalSeparator', 'CustomSeparator']),
  'cyclone': E('Cyclone', ['S', 'CY'], { in: ['in', 1], light: ['out', 1], heavy: ['out', 1] }, 'generic'),
  'centrifuge': E('Centrifuge', ['S', 'Z'], { in: ['in', 1], out: ['out', 1], heavy: ['out', 1] }, 'centrifuge', ['Centrifuge', 'FilteringCentrifuge', 'SedimentalCentrifuge']),
  'filter': E('Filter', ['F'], { in: ['in', 1], out: ['out', 1], heavy: ['out', 1] }, 'filter', ['Filter', 'LiquidFilter', 'GasFilter', 'CustomFilter']),
  'membrane': E('Membrane or reverse osmosis', ['RO', 'M', 'F'], { in: ['in', 1], out: ['out', 1], reject: ['out', 1] }, 'filter'),
  'water-treatment': E('Water treatment', ['WT', 'IX'], { in: ['in', 1], out: ['out', 1], waste: ['out', 1] }, 'demin'),
  'dryer': E('Dryer', ['D', 'TR'], through, 'dryer', ['Dryer', 'ConvectionDryer', 'HeatedSurfaceDryer', 'CustomDryer']),
  'mill': E('Mill or crusher', ['Z', 'M'], through, 'generic', ['Mill', 'Crusher', 'Grinder', 'CustomMill']),
  'electrolyser': E('Electrolyser', ['EL'], { in: ['in', 1], power: ['in', 2], h2: ['out', 1], o2: ['out', 1] }, 'stack'),
  // --- energy and the end of the line ---
  'turbine': E('Turbine', ['T', 'TU'], through, 'generic', ['SteamTurbine', 'GasTurbine']),
  'generator': E('Generator', ['G'], { out: ['out', 1] }, 'transformer', ['ElectricGenerator', 'AlternatingCurrentGenerator', 'DirectCurrentGenerator']),
  'motor': E('Motor or drive', ['M'], {}, null, ['Motor', 'ElectricMotor', 'CombustionEngine', 'AlternatingCurrentMotor', 'DirectCurrentMotor']),
  'transformer': E('Transformer or rectifier', ['TR'], { out: ['out', 1] }, 'transformer'),
  'flare': E('Flare', ['FL', 'F'], { in: ['in', 1] }, 'generic', ['Flare']),
  'chimney': E('Chimney', ['S', 'X'], { in: ['in', 1] }, 'generic', ['Chimney']),
  'consumer': E('Consumer', ['HALL', 'U'], through, 'racks'),
  'package': E('Package unit', ['PK', 'U', 'X'], through, 'generic', ['PackageUnit']),
  'unknown': E('Not known', [], two, 'generic', ['CustomEquipment']),

  // --- valves. What moves them is `actuator`, not a type of its own ---
  'valve': V('Valve', ['OperatedValve', 'CustomOperatedValve']), 'valve-gate': V('Gate valve', ['GateValve']), 'valve-globe': V('Globe valve', ['GlobeValve']), 'valve-ball': V('Ball valve', ['BallValve']),
  'valve-butterfly': V('Butterfly valve', ['ButterflyValve']), 'valve-plug': V('Plug valve', ['PlugValve']), 'valve-needle': V('Needle valve', ['NeedleValve']), 'valve-diaphragm': V('Diaphragm valve', ['DiaphragmValve']),
  'valve-angle': V('Angle valve', ['AngleValve', 'AngleGlobeValve', 'AngleBallValve', 'AnglePlugValve']), 'valve-3way': V('Three-way valve', ['ThreeWayValve'], { a: ['any', 1], b: ['any', 1], c: ['any', 1] }),
  'valve-check': V('Check valve', ['CheckValve', 'SwingCheckValve', 'GlobeCheckValve', 'CustomCheckValve'], through), 'valve-regulator': V('Pressure regulator', [], through),
  'valve-relief': V('Safety or relief valve', ['SpringLoadedGlobeSafetyValve', 'SpringLoadedAngleGlobeSafetyValve', 'CustomSafetyValveOrFitting'], through), 'rupture-disc': V('Rupture disc', ['RuptureDisc'], through),

  // --- other things in a pipe ---
  'reducer': F('Reducer', ['PipeReducer']), 'strainer': F('Strainer', ['Strainer', 'ConicalStrainer']), 'blind': F('Blind flange or cap', ['BlindFlange'], { a: ['any', 1] }), 'spectacle': F('Spectacle blind', ['LineBlind', 'ClampedFlangeCoupling']),
  'orifice': F('Orifice', ['RestrictionOrifice', 'FlowRestrictor']), 'steam-trap': F('Steam trap', ['SteamTrap'], through), 'flame-arrester': F('Flame arrester', ['FlameArrestor', 'InLineFlameArrestor']), 'sight-glass': F('Sight glass', ['SightGlass']),
  'flow-meter': F('Flow meter', ['MassFlowMeasuringElement', 'VolumeFlowMeasuringElement', 'ElectromagneticFlowMeter', 'VenturiTube', 'FlowNozzle']), 'hose': F('Hose', ['Hose']), 'compensator': F('Expansion joint', ['Compensator']), 'silencer': F('Silencer', ['Silencer']), 'fitting': F('Other fitting', ['PipeFitting', 'CustomPipeFitting']),

  // --- measuring and control. The letters say what it does, see plant.schema.json ---
  'instrument': { kind: 'instrument', label: 'Instrument', ports: {}, dexpi: ['ProcessInstrumentationFunction'] },

  // --- where pipes meet or leave ---
  'junction': { kind: 'junction', label: 'Junction', ports: {}, dexpi: ['PipeTee'] },
  'connector-sheet': { kind: 'connector', label: 'Goes on on another sheet', ports: { a: ['any', 1] }, dexpi: ['FlowInPipeOffPageConnector', 'FlowOutPipeOffPageConnector', 'PipeOffPageConnector'] },
  'connector-supply': { kind: 'connector', label: 'Comes from outside the plant', ports: { a: ['out', 1] }, dexpi: [] },
  'connector-delivery': { kind: 'connector', label: 'Leaves the plant', ports: { a: ['in', 1] }, dexpi: [] },
  'connector-waste': { kind: 'connector', label: 'Drain, vent or flare header', ports: { a: ['in', 1] }, dexpi: [] },
  'connector-open': { kind: 'connector', label: 'Open end, not known', ports: { a: ['any', 1] }, dexpi: [] },
};
export const KINDS = ['equipment', 'valve', 'fitting', 'instrument', 'junction', 'connector'];
export const typesOf = (kind) => Object.keys(CATALOG).filter((t) => CATALOG[t].kind === kind);

// Units are fixed, so no value carries one. What a drawing prints in other units is converted.
export const UNITS = {
  dn: 'mm', length: 'm', width: 'm', height: 'm', diameter: 'm', elevation: 'm', volume: 'm3', area: 'm2', flow: 'm3/h', massFlow: 'kg/h', power: 'kW', heat: 'kW', head: 'm', speed: '1/min',
  pressure: 'bar(g)', pressureMin: 'bar(g)', pressureMax: 'bar(g)', setPressure: 'bar(g)', temperature: '°C', temperatureMin: '°C', temperatureMax: '°C', mtbf: 'years between failures', repairTime: 'h', capacity: 'share of the need, 1 = all of it',
};
