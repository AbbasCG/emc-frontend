/**
 * «متطلبات التجهيز» (step 3) — pure rules shared by the editor, the approve gate and the tests: the editable draft, the merge body
 * (only changed keys; an emptied field sends null), and what approval still needs (the server's `missing_for_approval`, kept in step
 * with what the user has typed but not saved yet, since the approval sends those fields along).
 */
import type {
  DeliveryMode,
  OperationsSetup,
  OperationsSetupInput,
  OperationsSetupMissing,
} from '@/api/workshopRequestsApi'

export type TriState = 'yes' | 'no' | 'unknown'

export const VENUE_TEXT_FIELDS = [
  'city',
  'address',
  'hall_name',
  'map_url',
  'doors_open_time',
  'check_in_method',
  'accessibility',
  'coordinator_name',
  'coordinator_contact',
  'notes',
] as const
export type VenueTextField = (typeof VENUE_TEXT_FIELDS)[number]

export const REMOTE_FIELDS = ['platform', 'join_url', 'join_details', 'instructions'] as const
export type RemoteField = (typeof REMOTE_FIELDS)[number]

export const EQUIPMENT_FLAGS = ['screen', 'sound', 'internet'] as const
export type EquipmentFlag = (typeof EQUIPMENT_FLAGS)[number]

/** Fields only some viewers receive: the editor shows them only when the server sent them. */
export const INTERNAL_VENUE_FIELDS: readonly VenueTextField[] = ['coordinator_contact']
export const INTERNAL_REMOTE_FIELDS: readonly RemoteField[] = ['join_url', 'join_details', 'instructions']

export type SetupDraft = {
  mode: DeliveryMode | ''
  venue: Record<VenueTextField, string> & { seat_capacity: string; hall_arrangement: string }
  equipment: Record<EquipmentFlag, TriState>
  remote: Record<RemoteField, string>
}

export const MODE_LABELS: Record<DeliveryMode, string> = {
  in_person: 'حضوري',
  remote: 'عن بُعد',
  hybrid: 'مدمج',
}

/** The server's own messages for what approval needs (OperationsSetup::REQUIRED_VENUE / MODE_REQUIRED_MESSAGE). */
export const REQUIRED_VENUE: Record<'city' | 'address' | 'hall_name', string> = {
  city: 'المدينة مطلوبة للتنفيذ الحضوري.',
  address: 'العنوان مطلوب للتنفيذ الحضوري.',
  hall_name: 'اسم القاعة مطلوب للتنفيذ الحضوري.',
}
export const MODE_REQUIRED_MESSAGE = 'حدّد طريقة تنفيذ الورشة (حضوري أو عن بُعد أو مدمج).'

export const needsVenue = (mode: DeliveryMode | '' | null): boolean => mode === 'in_person' || mode === 'hybrid'
export const needsRemote = (mode: DeliveryMode | '' | null): boolean => mode === 'remote' || mode === 'hybrid'

const triOf = (v: boolean | null): TriState => (v === true ? 'yes' : v === false ? 'no' : 'unknown')
const flagOf = (v: TriState): boolean | null => (v === 'yes' ? true : v === 'no' ? false : null)
const str = (v: string | number | null | undefined): string => (v === null || v === undefined ? '' : String(v))

/** The editable copy of what the server holds (a missing setup — an older request — is an empty draft). */
export function draftFromSetup(setup: OperationsSetup | null): SetupDraft {
  const v = setup?.venue
  const r = setup?.remote
  const venue = Object.fromEntries(VENUE_TEXT_FIELDS.map((f) => [f, str(v?.[f])])) as Record<VenueTextField, string>
  const remote = Object.fromEntries(REMOTE_FIELDS.map((f) => [f, str(r?.[f])])) as Record<RemoteField, string>
  return {
    mode: setup?.delivery_mode ?? '',
    venue: { ...venue, seat_capacity: str(v?.seat_capacity), hall_arrangement: str(v?.equipment.hall_arrangement) },
    equipment: {
      screen: triOf(v?.equipment.screen ?? null),
      sound: triOf(v?.equipment.sound ?? null),
      internet: triOf(v?.equipment.internet ?? null),
    },
    remote,
  }
}

const clean = (v: string): string | null => {
  const t = v.trim()
  return t === '' ? null : t
}

/** A whole number goes as a number; anything else goes as typed, so the server answers with its own Arabic message. */
function capacityValue(raw: string): number | string | null {
  const t = raw.trim()
  if (t === '') return null
  return /^\d+$/.test(t) ? Number(t) : t
}

/**
 * The `setup` body: ONLY the keys whose value differs from what the server holds (the server merges, so untouched fields stay as
 * they are), an emptied field as null. Internal fields the viewer never received are never sent. Empty object = nothing changed.
 */
export function setupChanges(base: OperationsSetup | null, draft: SetupDraft): OperationsSetupInput {
  const from = draftFromSetup(base)
  const out: OperationsSetupInput = {}

  if (draft.mode !== from.mode) out.delivery_mode = draft.mode === '' ? null : draft.mode

  const venue: NonNullable<OperationsSetupInput['venue']> = {}
  for (const f of VENUE_TEXT_FIELDS) {
    if (INTERNAL_VENUE_FIELDS.includes(f) && !(base && f in base.venue)) continue
    if (clean(draft.venue[f]) !== clean(from.venue[f])) venue[f] = clean(draft.venue[f])
  }
  if (clean(draft.venue.seat_capacity) !== clean(from.venue.seat_capacity)) venue.seat_capacity = capacityValue(draft.venue.seat_capacity)
  const equipment: NonNullable<NonNullable<OperationsSetupInput['venue']>['equipment']> = {}
  for (const f of EQUIPMENT_FLAGS) {
    if (draft.equipment[f] !== from.equipment[f]) equipment[f] = flagOf(draft.equipment[f])
  }
  if (clean(draft.venue.hall_arrangement) !== clean(from.venue.hall_arrangement)) equipment.hall_arrangement = clean(draft.venue.hall_arrangement)
  if (Object.keys(equipment).length > 0) venue.equipment = equipment
  if (Object.keys(venue).length > 0) out.venue = venue

  const remote: NonNullable<OperationsSetupInput['remote']> = {}
  for (const f of REMOTE_FIELDS) {
    if (INTERNAL_REMOTE_FIELDS.includes(f) && !(base && f in base.remote)) continue
    if (clean(draft.remote[f]) !== clean(from.remote[f])) remote[f] = clean(draft.remote[f])
  }
  if (Object.keys(remote).length > 0) out.remote = remote

  return out
}

export const hasChanges = (input: OperationsSetupInput): boolean => Object.keys(input).length > 0

/**
 * What approving step 3 still needs, as the user's screen stands: the server's list (computed on the saved setup) minus what the
 * unsaved draft already settles, plus what the draft newly needs (e.g. switching to «حضوري» with no venue yet). The same rule as the
 * server (OperationsSetup::missingForApproval): a delivery mode, and for in-person / hybrid the city, address and hall name.
 */
export function missingForApproval(server: OperationsSetupMissing[], draft: SetupDraft): OperationsSetupMissing[] {
  const settled = (field: string): boolean => {
    if (field === 'setup.delivery_mode') return draft.mode !== ''
    const m = /^setup\.venue\.(city|address|hall_name)$/.exec(field)
    if (m) return draft.mode !== '' && (!needsVenue(draft.mode) || clean(draft.venue[m[1] as VenueTextField]) !== null)
    return false
  }
  const out = server.filter((m) => !settled(m.field))
  const seen = new Set(out.map((m) => m.field))
  const add = (field: string, message: string) => {
    if (!seen.has(field)) {
      seen.add(field)
      out.push({ field, message })
    }
  }
  if (draft.mode === '') add('setup.delivery_mode', MODE_REQUIRED_MESSAGE)
  else if (needsVenue(draft.mode)) {
    for (const [f, message] of Object.entries(REQUIRED_VENUE)) {
      if (clean(draft.venue[f as VenueTextField]) === null) add(`setup.venue.${f}`, message)
    }
  }
  return out
}

/** «HH:MM» in 24-hour time (the server's rule for the doors-open time); empty is allowed. */
export function timeProblem(raw: string): string | null {
  const t = raw.trim()
  if (t === '') return null
  return /^([01]\d|2[0-3]):[0-5]\d$/.test(t) ? null : 'وقت فتح الأبواب غير صحيح (الصيغة HH:MM).'
}

/** A link shown as a link only when it is http(s); anything else stays plain text. */
export const safeHttpUrl = (raw: string | null | undefined): string | null => (raw && /^https?:\/\//i.test(raw.trim()) ? raw.trim() : null)
