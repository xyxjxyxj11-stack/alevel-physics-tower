import type { SpriteKey } from '../assets/cc0-atlas.js';
import type { MapNodeType } from '../core/types.js';

export const HERO_SPRITE: SpriteKey = 'hero_physicist';

export const ENEMY_SPRITES: Record<string, SpriteKey> = {
  // Unit 1 (WPH11)
  enemy_friction_imp: 'en_friction',
  enemy_parallax_wisp: 'en_parallax',
  enemy_air_drag_blob: 'en_air_drag',
  enemy_zero_drift: 'en_zero_drift',
  enemy_systematic_error: 'en_sys_error',
  enemy_turbulent_eddy: 'en_turbulence',
  enemy_plastic_golem: 'en_plastic',
  enemy_torque_pendulum: 'en_torque',
  elite_momentum_warden: 'el_momentum',
  elite_young_colossus: 'el_young',
  boss_perpetual_machine: 'boss_perpetual',

  // Unit 4 (WPH14)
  u4_enemy_centrifugal_myth: 'en_bubble',
  u4_enemy_corona_spark: 'en_parallax',
  u4_enemy_leak_capacitor: 'en_asym_info',
  u4_enemy_eddy_core: 'en_pollution',
  u4_enemy_stray_flux: 'en_freerider',
  u4_enemy_neutrino_phantom: 'en_blackmarket',
  u4_enemy_relativistic_mass: 'en_immobile',
  u4_enemy_dipole_sentinel: 'en_rentseeker',
  u4_elite_capacitor_core: 'el_oligopoly',
  u4_elite_quark_collider: 'el_externality',
  u4_boss_cyclotron: 'el_momentum',

  // Unit 5 (WPH15)
  u5_enemy_heat_leak: 'en_moralhazard',
  u5_enemy_bg_rad: 'en_zero_drift',
  u5_enemy_celsius_trap: 'en_sys_error',
  u5_enemy_damping_ooze: 'en_air_drag',
  u5_enemy_resonance_shaker: 'en_turbulence',
  u5_enemy_decay_phantom: 'en_blackmarket',
  u5_enemy_tidal_golem: 'en_plastic',
  u5_enemy_red_giant: 'en_torque',
  u5_elite_fission_reactor: 'el_externality',
  u5_elite_shm_metronome: 'el_young',
  u5_boss_heat_death: 'boss_marketfail',
};

export const RELIC_SPRITES: Record<string, SpriteKey> = {
  // Unit 1
  relic_vernier_caliper: 'rel_caliper',
  relic_photogate: 'rel_photogate',
  relic_ticker_timer: 'rel_ticker',
  relic_air_track: 'rel_airtrack',
  relic_spring_dynamometer: 'rel_spring',
  relic_micrometer: 'rel_micrometer',
  relic_stokes_viscometer: 'rel_viscometer',
  relic_newton_cradle: 'rel_cradle',
  relic_plummet_line: 'rel_plummet',
  relic_joule_calorimeter: 'rel_calorimeter',

  // Unit 4
  u4_relic_hall_probe: 'rel_compass',
  u4_relic_oscilloscope: 'rel_photogate',
  u4_relic_dee_chamber: 'rel_ticker',
  u4_relic_cloud_chamber: 'rel_airtrack',
  u4_relic_van_de_graaff: 'rel_shield_crest',
  u4_relic_solenoid_core: 'rel_micrometer',
  u4_relic_gold_foil: 'rel_coin_pile',
  u4_relic_superconduct_ring: 'rel_cradle',
  u4_relic_scintillator: 'rel_permit',
  u4_relic_quark_chart: 'rel_book_gold',

  // Unit 5
  u5_relic_geiger_tube: 'rel_caliper',
  u5_relic_ntc_thermistor: 'rel_calorimeter',
  u5_relic_bourdon_gauge: 'rel_scales',
  u5_relic_resonance_fork: 'rel_spring',
  u5_relic_lead_collimator: 'rel_shield_crest',
  u5_relic_prism_spectro: 'rel_compass',
  u5_relic_kepler_orrery: 'rel_viscometer',
  u5_relic_cepheid_catalog: 'rel_book_gold',
  u5_relic_liquid_n2: 'rel_plummet',
  u5_relic_hubble_scope: 'rel_permit',
};

export const MAP_NODE_SPRITES: Record<MapNodeType, SpriteKey> = {
  battle: 'map_battle',
  elite: 'map_elite',
  event: 'map_event',
  rest: 'map_rest',
  shop: 'map_shop',
  boss: 'map_boss',
};

export const CARD_SPRITES: Record<string, SpriteKey> = {
  // Unit 1
  card_vector_strike: 'art_vector',
  card_freebody_guard: 'art_guard',
  card_impulse_strike: 'art_impulse',
  card_cushion_zone: 'art_cushion',
  card_elastic_collision: 'art_elastic',
  card_inelastic_slam: 'art_inelastic',
  card_suvat_dash: 'art_dash',
  card_freefall_drop: 'art_freefall',
  card_vector_resolve: 'art_resolve',
  card_hooke_coil: 'art_hooke',
  card_upthrust_float: 'art_upthrust',
  card_laminar_shield: 'art_laminar',
  card_notch_stress: 'art_stress',
  card_projectile_volley: 'art_volley',
  card_watt_burst: 'art_watt',
  card_zero_calibration: 'art_zero',
  card_inertia_law: 'art_inertia',
  card_terminal_velocity: 'art_terminal',
  card_stokes_damping: 'art_damping',
  card_torque_lever: 'art_torque',
  card_strain_release: 'art_strain',
  card_reynolds_vortex: 'art_vortex',
  card_momentum_conservation: 'art_conserve',
  card_work_energy_loop: 'art_loop',
  card_young_rigidity: 'art_young_rigid',
  card_recoil_thruster: 'art_recoil',
  card_crumple_chassis: 'art_crumple',
  card_dimensional_check: 'art_calibrate',
  card_elastic_limit_break: 'art_limitbreak',
  card_high_efficiency_engine: 'art_power',
  card_momentum_cascade: 'art_elastic',
  card_gravitational_well: 'art_gravity',
  card_hysteresis_armor: 'art_hysteresis',
  card_inertia_keep: 'art_young_rigid',
  card_power_fv_overdrive: 'art_power',
  card_precision_experiment: 'art_calibrate',

  // Unit 4
  u4_card_lorentz_arc: 'art_watt',
  u4_card_faraday_cage: 'art_guard',
  u4_card_cap_discharge: 'art_power',
  u4_card_lenz_damper: 'art_cushion',
  u4_card_centripetal_whip: 'art_vortex',
  u4_card_2d_vector_clash: 'art_inelastic',
  u4_card_coulomb_repel: 'art_impulse',
  u4_card_equipotential: 'art_laminar',
  u4_card_rc_time_const: 'art_hooke',
  u4_card_eddy_brake: 'art_damping',
  u4_card_flux_cut: 'art_dash',
  u4_card_thermionic_beam: 'art_volley',
  u4_card_alpha_scatter: 'art_stress',
  u4_card_debroglie_ping: 'art_vector',
  u4_card_ground_sync: 'art_zero',
  u4_card_dielectric_lock: 'art_inertia',
  u4_card_linac_drift: 'art_terminal',
  u4_card_fleming_lh: 'art_torque',
  u4_card_cap_surge_dump: 'art_strain',
  u4_card_bubble_spiral: 'art_loop',
  u4_card_angular_boost: 'art_conserve',
  u4_card_radial_field_wall: 'art_young_rigid',
  u4_card_conservation_audit: 'art_calibrate',
  u4_card_banked_track: 'art_recoil',
  u4_card_cyclotron_overdrive: 'art_limitbreak',
  u4_card_pair_annihilation: 'art_gravity',
  u4_card_lnv_cascade: 'art_elastic',
  u4_card_supercond_coil: 'art_crumple',
  u4_card_transformer_boost: 'art_resolve',
  u4_card_quark_confinement: 'art_hysteresis',

  // Unit 5
  u5_card_alpha_burst: 'art_freefall',
  u5_card_lead_shield: 'art_young_rigid',
  u5_card_shm_restore: 'art_elastic',
  u5_card_latent_barrier: 'art_upthrust',
  u5_card_kinetic_pressure: 'art_impulse',
  u5_card_critical_damping: 'art_damping',
  u5_card_gravity_slingshot: 'art_gravity',
  u5_card_thermal_capacity: 'art_guard',
  u5_card_isothermal_compress: 'art_hooke',
  u5_card_ductile_damper: 'art_crumple',
  u5_card_beta_penetrate: 'art_dash',
  u5_card_gamma_sweep: 'art_volley',
  u5_card_wien_shift: 'art_stress',
  u5_card_redshift_ping: 'art_watt',
  u5_card_bg_subtract: 'art_zero',
  u5_card_adiabatic_shell: 'art_inertia',
  u5_card_kepler_orbit: 'art_terminal',
  u5_card_fission_chain: 'art_torque',
  u5_card_grav_well_crush: 'art_strain',
  u5_card_exp_decay_dot: 'art_vortex',
  u5_card_resonance_drive: 'art_conserve',
  u5_card_dark_matter_halo: 'art_laminar',
  u5_card_standard_candle: 'art_calibrate',
  u5_card_pendulum_swing: 'art_recoil',
  u5_card_stellar_fusion: 'art_limitbreak',
  u5_card_supernova_flare: 'art_power',
  u5_card_stefan_t4_surge: 'art_loop',
  u5_card_iron56_peak: 'art_hysteresis',
  u5_card_dark_energy_exp: 'art_resolve',
  u5_card_white_dwarf_core: 'art_cushion',
};

export function getCardSprite(defId: string): SpriteKey {
  return CARD_SPRITES[defId] ?? 'art_vector';
}

export function getEnemySprite(defId: string): SpriteKey {
  return ENEMY_SPRITES[defId] ?? 'en_friction';
}

export function getRelicSprite(relicId: string): SpriteKey {
  return relicId.startsWith('elite_medal_')
    ? 'rel_shield_crest'
    : (RELIC_SPRITES[relicId] ?? 'rel_caliper');
}
