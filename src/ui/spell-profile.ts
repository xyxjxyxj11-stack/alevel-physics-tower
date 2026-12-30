import { getCatalogForUnit } from '../core/catalog.js';
import { inferBaseUnitFromTopic, type EffectType, type PhysicsTopic } from '../core/types.js';
import type { Palette } from './strike-art.js';

export type SpellStyle =
  | 'arc'
  | 'impact'
  | 'blade'
  | 'nova'
  | 'shield'
  | 'charge'
  | 'draw'
  | 'field';

// Trim follows the physics even when a card travels into another unit.
// Retain the established orange impulse, cyan capacitor and violet nucleus.
const spectrum: Record<PhysicsTopic, Palette> = {
  quantities_vectors: ['#18c4af', '#9dffe6'],
  forces_newton: ['#278cff', '#87edff'],
  kinematics: ['#fc4e60', '#ffc09c'],
  momentum: ['#ff712c', '#ffdb63'],
  materials: ['#f98530', '#ffe1a2'],
  fluids: ['#0daabb', '#7affee'],
  work_energy_power: ['#ec9b19', '#fffa8b'],
  u4_further_mech: ['#5468fd', '#a3deff'],
  u4_electric_fields: ['#667dff', '#bcceff'],
  u4_capacitance: ['#23a3ff', '#65faff'],
  u4_magnetic_induction: ['#009bbd', '#72ffde'],
  u4_particle_physics: ['#00baff', '#a9eaff'],
  u5_thermodynamics: ['#ff613f', '#ffd895'],
  u5_nuclear: ['#a15aff', '#ff9afa'],
  u5_gravity: ['#4754df', '#a1beff'],
  u5_oscillations: ['#de4ccc', '#ffbddd'],
  u5_cosmology: ['#965bff', '#e9bbff'],
};
const accents: Record<string, Palette> = {
  mx_brake: ['#0ad195', '#acffd2'],
  card_work_energy_loop: ['#ad54f7', '#ffd0fc'],
  card_precision_experiment: ['#c7a456', '#fff5ab'],
  card_reynolds_vortex: ['#1774e6', '#91ccff'],
  card_hooke_coil: ['#dd7a28', '#ffe7ac'],
  u4_card_alpha_scatter: ['#ffb332', '#fff49b'],
  u5_card_wien_shift: ['#2476ff', '#9af6ff'],
  u5_card_redshift_ping: ['#ff3344', '#ffad8f'],
  u5_card_stellar_fusion: ['#ff7627', '#fffba3'],
  u5_card_latent_barrier: ['#995aff', '#ffadfa'],
  u5_card_white_dwarf_core: ['#8d72ff', '#e5faff'],
  st_ice: ['#398aff', '#b3fbff'],
  st_cold: ['#34b7ff', '#c2faff'],
};

// A cast is classified once, from the effects that actually ran. An incorrect
// answer still plays the base version. Expansion ids (em_, st_) have no unit
// prefix, so using the topic also works for cards carried between chapters.
export function spellProfile(defId: string, charged = false, upgraded = false) {
  const cards = getCatalogForUnit('U1+U4+U5').cards;
  const slot = cards.findIndex((d) => d.id === defId);
  const card = cards[slot];
  const topic = card?.topic ?? 'forces_newton';
  // Space adjacent designs around a turn by the golden angle. This is a
  // constant for each card; playback never samples the battle generator.
  const variant = ((Math.max(0, slot) * 0.618033989) % 1) * 2 - 1;
  const stats = upgraded ? card?.upgraded : card?.base;
  const has = (key: EffectType) =>
    !!stats?.baseEffects.some((e) => e.type === key) ||
    (charged && !!stats?.chargeBonusEffects?.some((e) => e.type === key));
  const chapter = card && inferBaseUnitFromTopic(card.topic);
  const unit = chapter === 'U5' ? 2 : chapter === 'U4' ? 1 : 0;
  const attack = card?.category === 'attack' || has('damage');
  const field = has('apply_turbulence') || has('apply_damping') || has('decay');
  const arc =
    has('discharge') ||
    (attack &&
      unit === 1 &&
      card?.topic !== 'u4_further_mech' &&
      card?.topic !== 'u4_particle_physics');
  const blade =
    attack &&
    (card?.rarity === 'rare' ||
      (charged &&
        ((card?.base.cost ?? 0) >= 2 ||
          defId === 'mx_step' ||
          defId === 'u5_card_pendulum_swing')));
  const kinetic =
    !has('damage_all') &&
    (unit === 0 ||
      card?.topic === 'u4_further_mech' ||
      [
        'u5_card_shm_restore',
        'u5_card_kinetic_pressure',
        'u5_card_fission_chain',
        'u5_card_pendulum_swing',
      ].includes(defId));
  let style: SpellStyle;
  if (attack) style = blade ? 'blade' : arc ? 'arc' : kinetic ? 'impact' : 'nova';
  else if (card?.category === 'defense') style = 'shield';
  else if (field) style = 'field';
  else if (card?.category === 'power' || has('energy') || has('multiply_momentum'))
    style = 'charge';
  else if (has('draw')) style = 'draw';
  else style = 'charge';

  return {
    defId,
    topic,
    palette: accents[defId] ?? spectrum[topic],
    variant,
    unit,
    style,
    charged,
    upgraded,
    arc,
    field,
    voltage: has('voltage'),
    phase: has('phase_guard') || has('shift_phase'),
    drop: defId === 'card_freefall_drop',
    // Seconds from cast, seconds before contact, and local pose hold.
    at: blade ? 0.38 : !attack ? (charged ? 0.18 : 0.12) : charged ? 0.275 : 0.185,
    lead: blade ? 0.22 : 0.097,
    hold: blade ? 0.065 : 0,
  };
}

export type SpellProfile = ReturnType<typeof spellProfile>;
