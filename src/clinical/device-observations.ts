type SubjectReference = Readonly<{
  type: 'Patient'
  identifier: Readonly<{ value: string }>
}>

type LocalizedLabel = Readonly<{
  text: string
  _text?: Readonly<{ extension: readonly Readonly<{
    url: string
    extension: readonly Readonly<{ url: string; valueCode?: string; valueString?: string }>[]
  }>[] }>
}>

type Concept = LocalizedLabel & Readonly<{ coding: readonly Readonly<{ system: string; code: string }>[] }>
type Reference = Readonly<{ reference: string }>
type Quantity = Readonly<{ value: number; unit: string; system: string; code: string }>

export type DeviceObservationResource =
  | Readonly<{ resourceType: 'Device'; id: string; patient: SubjectReference; deviceName: readonly Readonly<{ name: string; _name?: LocalizedLabel['_text']; type: 'user-friendly-name' }>[] }>
  | Readonly<{ resourceType: 'DeviceMetric'; id: string; source: Reference; type: Concept; category: 'measurement' }>
  | (Readonly<{ resourceType: 'Observation'; id: string; subject: SubjectReference; device: Reference; status: 'final'; code: Concept; effectiveDateTime: string }>
      & (Readonly<{ valueQuantity: Quantity; valueInteger?: never }> | Readonly<{ valueInteger: number; valueQuantity?: never }>))

export type DeviceObservationBundle = Readonly<{
  resourceType: 'Bundle'
  type: 'collection'
  entry: readonly Readonly<{ fullUrl: string; resource: DeviceObservationResource }>[]
}>

export const FHIR_TRANSLATION_EXTENSION = 'http://hl7.org/fhir/StructureDefinition/translation'

export function deviceObservationLabel(label: LocalizedLabel, locale: string): string {
  const language = locale.split('-')[0]
  return label._text?.extension
    .filter(extension => extension.url === FHIR_TRANSLATION_EXTENSION)
    .find(extension => extension.extension.some(part => part.url === 'lang' && part.valueCode === language))
    ?.extension.find(part => part.url === 'content')?.valueString ?? label.text
}
