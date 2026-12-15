'use client'

import { Fragment, useId, useRef, useState, type ReactNode } from 'react'
import { FHIR_IPS_CLINICAL_ARTIFACT_SCHEMAS, FHIR_IPS_SECTION_CODES, FhirIpsClinicalArtifactTypes, ResourceTypesFhirR4, type FhirIpsClinicalArtifactType } from 'fhir-data-utils-ts'
import {
  getLocalTextAndIntDisplay,
  toClinicalResourceCardView,
  toClinicalSectionViews,
  type ClinicalResourceBundleLike,
  type ClinicalResourceDisplayOptions,
  type ClinicalResourceEntryLike,
  type ClinicalSectionView,
  type ClinicalTerminologyTranslationInput,
} from 'fhir-data-utils-ts/clinical-resource-view'
import { CodedConceptPropertyV2 } from './ClinicalArtifactPropertiesV2.js'
import type { ClinicalTerminologyCandidate, ClinicalTerminologySearch } from './ClinicalArtifactEditor.js'
import { ClinicalSectionSummary } from './ClinicalSectionSummary.js'
import { IpsBookletPrintPreview, type IpsBookletIdentity } from './IpsBookletPrintPreview.js'
import { ClinicalTimeline, type ClinicalTimelineFacet, type ClinicalTimelineLabels } from './ClinicalTimeline.js'

export type IpsBundleSummaryProps = Readonly<{
  bundle: ClinicalResourceBundleLike
  locale?: string
  timeZone?: string
  translateCode?: (input: ClinicalTerminologyTranslationInput) => string | undefined
  emptyLabel: string
  noSectionsLabel?: string
  /** Omits Composition sections that resolve to no resources. */
  hideEmptySections?: boolean
  /** Search the host-authorized Bundle and preserve the original IPS grouping. */
  searchable?: boolean
  /** Browse the authorized sections and open one section at a time. */
  sectionBrowser?: boolean
  /** Host-verified card identity for the printable authorized bundle. */
  booklet?: IpsBookletIdentity
  searchTerminology?: (input: ClinicalTerminologySearch) => Promise<readonly ClinicalTerminologyCandidate[]>
  sectionTitle?: (section: ClinicalSectionView) => string
  resourceTypeLabel?: (resourceType: string) => string
  sectionActions?: (section: ClinicalSectionView) => ReactNode
  /** Resource-owned actions such as edit or delete, rendered inside that resource card. */
  resourceActions?: (section: ClinicalSectionView, resource: ClinicalSectionView['resources'][number]) => ReactNode
  timeline?: Readonly<{
    labels: ClinicalTimelineLabels
    sectionFacetLabel: string
    resourceTypeFacetLabel: string
  }>
}>

/**
 * Renders every section declared by an IPS Composition and the cards referenced
 * by each section.
 *
 * The shared clinical reader owns Bundle traversal, section placement and card
 * projection. `Composition.section.entry` is authoritative for placement;
 * an explicit collection without a Composition uses resource-type display groups
 * for the existing supported clinical kinds, without assigning IPS membership.
 * native FHIR fields or canonical `resource.meta.claims` provide card content.
 * This component performs no ingestion, persistence or GW call.
 */
export function IpsBundleSummary({
  bundle,
  locale,
  timeZone,
  translateCode,
  emptyLabel,
  noSectionsLabel = emptyLabel,
  hideEmptySections = false,
  searchable = false,
  sectionBrowser = false,
  booklet,
  searchTerminology,
  sectionTitle: customSectionTitle,
  resourceTypeLabel: customResourceTypeLabel,
  sectionActions,
  resourceActions,
  timeline,
}: IpsBundleSummaryProps) {
  const es = locale?.startsWith('es')
  const resourceTypeLabel = customResourceTypeLabel ?? ((type: string) => es ? spanishResourceTypes[type] ?? type : type)
  const sectionTitle = customSectionTitle ?? ((section: ClinicalSectionView) => {
    const code = section.code?.split('|').at(-1)
    return es && code ? spanishSections[code] ?? section.title : section.title
  })
  const entries = bundle.entry ?? bundle.data ?? []
  const displayOptions = { ...(locale === undefined ? {} : { locale }), ...(translateCode === undefined ? {} : { translateCode }) }
  const collectionWithoutComposition = bundle.type === 'collection'
    && !entries.some(entry => entry.resource?.resourceType === ResourceTypesFhirR4.Composition)
  const allSections = (collectionWithoutComposition
    ? collectionResourceGroups(entries, displayOptions, resourceTypeLabel)
    : toClinicalSectionViews(bundle, displayOptions))
    .filter(section => !hideEmptySections || section.resources.length > 0)
  const nativeResources = new Map((bundle.entry ?? bundle.data ?? []).flatMap((entry) =>
    entry.fullUrl && entry.resource ? [[entry.fullUrl, entry.resource] as const] : [],
  ))

  const headingId = useId()
  const searchHeading = useRef<HTMLHeadingElement>(null)
  const [type, setType] = useState('')
  const [sectionId, setSectionId] = useState('')
  const [query, setQuery] = useState(emptyQuery)
  const [sectionQuery, setSectionQuery] = useState('')
  const [openSection, setOpenSection] = useState<string | null>(null)
  const browserId = useId()
  const changeOpenSection = (key: string | null) => {
    setOpenSection(key)
    setSectionQuery('')
  }
  const scopedSections = allSections.filter(section => !sectionId || sectionKey(section) === sectionId)
  const resourceTypes = uniqueOptions(scopedSections.flatMap(section => section.resources.map(resource => ({
    id: resource.resourceType,
    label: resourceTypeLabel?.(resource.resourceType) ?? resource.resourceType,
  }))))
  const selectedSectionCode = scopedSections[0]?.code?.split('|').at(-1)
  const catalogueTypes = resourceTypes.length || !sectionId
    ? resourceTypes.map(option => option.id)
    : Object.values(FHIR_IPS_CLINICAL_ARTIFACT_SCHEMAS)
        .filter(schema => schema.sectionCode.split('|').at(-1) === selectedSectionCode)
        .map(schema => schema.resourceType)
  const resourceType = resourceTypes.some(option => option.id === type) ? type : ''
  const filterActive = searchable && Boolean(sectionId || resourceType || query.text.trim() || query.code)
  const scopedResources = scopedSections.flatMap(section => section.resources).filter(resource => !resourceType || resource.resourceType === resourceType)
  const sections = !filterActive ? allSections : scopedSections.flatMap(section => {
    const resources = section.resources.filter(resource =>
      (!resourceType || resource.resourceType === resourceType)
      && matchesQuery(resource, nativeResources.get(resource.fullUrl ?? ''), query))
    return resources.length ? [{ ...section, resources }] : []
  })
  const copy = es ? {
    heading: sectionBrowser ? 'Buscar en el Índice Unificado de Salud' : 'Buscar en el resumen', section: 'Sección', type: 'Tipo de recurso', all: 'Todos',
    hint: 'Busca por texto, voz o código en los registros de esta tarjeta.',
    concept: 'Concepto o código', searchSection: 'Buscar en esta sección', sectionText: 'Texto de búsqueda', reset: 'Borrar filtros', noResults: 'No hay registros en este resumen que coincidan con la búsqueda.',
    searchTerminology: 'Buscar códigos', terminologyLoading: 'Buscando…', terminologyUnavailable: 'No se pudieron cargar los códigos.',
    terminologyEmpty: 'No hay códigos coincidentes.', terminologySources: 'Catálogos', selectCandidate: 'Seleccionar',
    clearCoding: 'Quitar código', canonicalCode: 'Código', canonicalDisplay: 'Término',
  } : {
    heading: sectionBrowser ? 'Search the Unified Health Index' : 'Search summary', section: 'Section', type: 'Resource type', all: 'All',
    hint: 'Search this card’s records by text, voice or code.',
    concept: 'Concept or code', searchSection: 'Search this section', sectionText: 'Search text', reset: 'Clear filters', noResults: 'No records in this summary match the search.',
    searchTerminology: 'Find codes', terminologyLoading: 'Searching…', terminologyUnavailable: 'Could not load codes.',
    terminologyEmpty: 'No matching codes.', terminologySources: 'Catalogues', selectCandidate: 'Select',
    clearCoding: 'Clear code', canonicalCode: 'Code', canonicalDisplay: 'Term',
  }

  if (!allSections.length && !searchable) {
    return <p className="uhcp-clinical-empty" data-ips-summary-empty>{noSectionsLabel}</p>
  }

  const timelineEntries = sections.flatMap((section, sectionIndex) => section.resources.flatMap((resource, resourceIndex) =>
    resource.date ? [{
      id: resource.fullUrl ?? `${sectionIndex}:${resourceIndex}:${resource.resourceType}`,
      title: resource.title,
      dateTime: resource.date,
      facets: {
        section: [section.code ?? section.title],
        resourceType: [resource.resourceType],
      },
      content: <small>{resourceTypeLabel?.(resource.resourceType) ?? resource.resourceType}</small>,
    }] : [],
  ))
  const timelineFacets: readonly ClinicalTimelineFacet[] = timeline ? [
    {
      id: 'section',
      label: timeline.sectionFacetLabel,
      options: uniqueOptions(sections.map((section) => ({ id: section.code ?? section.title, label: sectionTitle(section) }))),
    },
    {
      id: 'resourceType',
      label: timeline.resourceTypeFacetLabel,
      options: uniqueOptions(sections.flatMap((section) => section.resources.map((resource) => ({
        id: resource.resourceType,
        label: resourceTypeLabel?.(resource.resourceType) ?? resource.resourceType,
      })))),
    },
  ] : []

  function renderSection(section: ClinicalSectionView, sectionIndex: number, forPrint = false) {
    return (
      <ClinicalSectionSummary
        key={section.code ?? `${section.title}:${sectionIndex}`}
        code={section.code ?? ''}
        title={sectionTitle(section)}
        resources={section.resources.map((resource, resourceIndex) => {
          const details = observationComponentDetails(nativeResources.get(resource.fullUrl ?? ''))
          return {
          key: resource.fullUrl ?? `${resource.resourceType}:${resourceIndex}:${resource.title}`,
          title: resource.title,
          resourceType: resource.resourceType,
          ...(resource.date === undefined ? {} : { date: resource.date }),
          ...(details === undefined ? {} : { details }),
          actions: forPrint ? undefined : resourceActions?.(section, resource),
        }})}
        emptyLabel={emptyLabel}
        collapsibleRecords={sectionBrowser && !forPrint}
        {...(resourceTypeLabel === undefined ? {} : { resourceTypeLabel })}
        actions={forPrint ? undefined : <>
          {!collectionWithoutComposition ? sectionActions?.(section) : undefined}
          {searchable && !sectionBrowser && section.resources.length > 0 && <button type="button" onClick={() => {
            setSectionId(sectionKey(section))
            setType('')
            setQuery(emptyQuery)
            changeOpenSection(null)
            searchHeading.current?.focus()
          }}>{copy.searchSection}</button>}
        </>}
        {...(locale === undefined ? {} : { locale })}
        {...(timeZone === undefined ? {} : { timeZone })}
      />
    )
  }

  const activeSection = openSection === null && filterActive
    ? sections[0]
    : sections.find(section => sectionKey(section) === openSection)

  function renderConceptSearch(
    key: string,
    value: typeof emptyQuery,
    onChange: (next: typeof emptyQuery) => void,
    records: ClinicalSectionView['resources'],
    types: readonly string[],
  ) {
    return <CodedConceptPropertyV2 key={key} resourceType={types.length === 1 ? types[0]! : ResourceTypesFhirR4.Composition}
      codeClaim="code" textClaim="text" label={copy.concept} locale={locale ?? 'en'} copy={copy}
      {...value} onChange={onChange}
      searchTerminology={async input => {
        const text = comparable(input.text)
        const recorded = records.flatMap(resource => resourceCodes(resource, nativeResources.get(resource.fullUrl ?? '')))
          .filter(candidate => comparable(`${candidate.code} ${candidate.display}`).includes(text))
        const catalogue = searchTerminology ? await searchSummaryCatalogues(input, types, searchTerminology, recorded.length > 0) : []
        return [...new Map([...recorded, ...catalogue].map(candidate => [`${candidate.system}|${candidate.code}`, candidate])).values()].slice(0, input.limit)
      }}
    />
  }

  function renderOpenSection(section: ClinicalSectionView, index: number) {
    const filtering = Boolean(sectionQuery.trim())
    const resources = filtering
      ? section.resources.filter(resource => matchesQuery(resource, nativeResources.get(resource.fullUrl ?? ''), { ...emptyQuery, text: sectionQuery }))
      : section.resources
    return <>
      {searchable && section.resources.length > 0 && <details className="uhcp-ips-search uhcp-ips-section-search">
        <summary>{copy.searchSection}</summary>
        <label className="uhcp-ips-section-text">{copy.sectionText}
          <input type="search" value={sectionQuery} onChange={event => setSectionQuery(event.currentTarget.value)} />
        </label>
      </details>}
      {filtering && !resources.length && <p role="status">{copy.noResults}</p>}
      {renderSection({ ...section, resources }, index)}
    </>
  }

  return (
    <div className="uhcp-clinical-summary" data-ips-summary>
      {booklet && allSections.length > 0 && <IpsBookletPrintPreview identity={booklet} es={Boolean(es)}>
        {allSections.map((section, index) => renderSection(section, index, true))}
      </IpsBookletPrintPreview>}
      {searchable && allSections.length > 0 && <section className="uhcp-ips-search" aria-labelledby={headingId}>
        <div className="uhcp-ips-search-heading">
          <h3 id={headingId} tabIndex={-1} ref={searchHeading}>{copy.heading}</h3>
          <p>{copy.hint}</p>
        </div>
        <div className="uhcp-ips-search-filters">
        <label>{copy.section}<select aria-label={copy.section} value={sectionId}
          onChange={event => { setSectionId(event.currentTarget.value); setType(''); setQuery(emptyQuery); changeOpenSection(null) }}>
          <option value="">{copy.all}</option>
          {allSections.map(section => <option key={sectionKey(section)} value={sectionKey(section)}>{sectionTitle(section)}</option>)}
        </select></label>
        {(!sectionId || resourceTypes.length > 1) && <label>{copy.type}<select aria-label={copy.type} value={resourceType}
          onChange={event => { setType(event.currentTarget.value); setQuery(emptyQuery); changeOpenSection(null) }}>
          <option value="">{copy.all}</option>
          {resourceTypes.map(option => <option key={option.id} value={option.id}>{option.label}</option>)}
        </select></label>}
        </div>
        {renderConceptSearch(`${sectionId}:${resourceType}`, query, value => { setQuery(value); changeOpenSection(null) },
          scopedResources, resourceType ? [resourceType] : catalogueTypes)}
        {filterActive && <button className="uhcp-ips-clear" type="button" onClick={() => { setSectionId(''); setType(''); setQuery(emptyQuery); changeOpenSection(null) }}>{copy.reset}</button>}
      </section>}
      {!sections.length && <p role="status">{filterActive ? copy.noResults : noSectionsLabel}</p>}
      {timeline && timeZone && timelineEntries.length ? <ClinicalTimeline
        entries={timelineEntries}
        facets={timelineFacets}
        locale={locale ?? 'en'}
        timeZone={timeZone}
        labels={timeline.labels}
      /> : null}
      {sectionBrowser && sections.length > 0 ? <div className="uhcp-ips-browser">
        <h3>{es ? 'Secciones de salud' : 'Health sections'}</h3>
        <ul className="uhcp-ips-section-list">
          {sections.map((section, index) => {
            const key = sectionKey(section)
            const expanded = activeSection === section
            const panelId = `${browserId}-${index}`
            return <Fragment key={key}>
              <li>
                <button type="button" aria-expanded={expanded} aria-controls={panelId}
                  onClick={() => changeOpenSection(expanded ? '' : key)}>
                  <span>{sectionTitle(section)}</span>
                  <span className="uhcp-ips-section-count">{section.resources.length}</span>
                  <svg aria-hidden="true" className="uhcp-ips-section-chevron" viewBox="0 0 16 16" fill="none">
                    <path d="m4 6 4 4 4-4" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" />
                  </svg>
                </button>
              </li>
              <li id={panelId} className="uhcp-ips-selected-section" hidden={!expanded}>
                {expanded && renderOpenSection(section, index)}
              </li>
            </Fragment>
          })}
        </ul>
      </div> : sections.map((section, index) => renderSection(section, index))}


    </div>
  )
}

const spanishSections: Readonly<Record<string, string>> = {
  [FHIR_IPS_SECTION_CODES.Immunizations]: 'Vacunaciones',
  [FHIR_IPS_SECTION_CODES.VitalSigns]: 'Constantes vitales',
  [FHIR_IPS_SECTION_CODES.DiagnosticResults]: 'Resultados diagnósticos y de laboratorio',
  [FHIR_IPS_SECTION_CODES.SocialHistory]: 'Historial social',
  [FHIR_IPS_SECTION_CODES.PregnancyHistory]: 'Historial de embarazo',
  [FHIR_IPS_SECTION_CODES.Problems]: 'Problemas y condiciones activas',
  [FHIR_IPS_SECTION_CODES.Allergies]: 'Alergias y reacciones adversas',
  [FHIR_IPS_SECTION_CODES.Medications]: 'Historial de medicación',
  [FHIR_IPS_SECTION_CODES.Procedures]: 'Historial de procedimientos',
  [FHIR_IPS_SECTION_CODES.MedicalDevices]: 'Dispositivos médicos',
  [FHIR_IPS_SECTION_CODES.AdvanceDirectives]: 'Directivas anticipadas',
  [FHIR_IPS_SECTION_CODES.PlanOfCare]: 'Plan de cuidados',
  [FHIR_IPS_SECTION_CODES.FunctionalStatus]: 'Estado funcional',
  '10157-6': 'Antecedentes familiares',
  '69730-0': 'Inquietudes del paciente',
  [FHIR_IPS_SECTION_CODES.Alerts]: 'Alertas',
  [FHIR_IPS_SECTION_CODES.Goals]: 'Objetivos',
  [FHIR_IPS_SECTION_CODES.PastIllness]: 'Antecedentes personales',
}
const spanishResourceTypes: Readonly<Record<string, string>> = {
  Immunization: 'Vacunación', Observation: 'Observación', AllergyIntolerance: 'Alergia o intolerancia',
  Condition: 'Problema de salud', Procedure: 'Procedimiento', DiagnosticReport: 'Informe diagnóstico',
  MedicationStatement: 'Medicación', MedicationRequest: 'Prescripción', Device: 'Dispositivo', DeviceUseStatement: 'Uso de dispositivo',
  CarePlan: 'Plan de cuidados', Flag: 'Alerta', FamilyMemberHistory: 'Antecedente familiar',
}

async function searchSummaryCatalogues(
  input: ClinicalTerminologySearch,
  resourceTypes: readonly string[],
  search: NonNullable<IpsBundleSummaryProps['searchTerminology']>,
  hasRecordedMatches: boolean,
) {
  const requests = resourceTypes.flatMap(resourceType => {
    const schema = FHIR_IPS_CLINICAL_ARTIFACT_SCHEMAS[resourceType as FhirIpsClinicalArtifactType]
    const claim = schema?.terminologyTextClaims[0]?.replace(/-text$/u, '')
    return claim ? [search({ ...input, resourceType, claim })] : []
  })
  const results = await Promise.allSettled(requests)
  const complete = results.filter(result => result.status === 'fulfilled')
  if (results.length && !complete.length && !hasRecordedMatches) throw new Error('ips_terminology_unavailable')
  return complete.flatMap(result => result.value)
}

const emptyQuery = { text: '', code: '', display: '' }
const sectionKey = (section: ClinicalSectionView) => section.code ?? section.title
const comparable = (value: string) => value.normalize('NFD').replace(/\p{M}/gu, '').toLowerCase().trim()

function matchesQuery(
  view: ClinicalSectionView['resources'][number],
  native: ClinicalResourceEntryLike['resource'],
  query: typeof emptyQuery,
) {
  const codes = resourceCodes(view, native)
  if (query.code) return codes.some(candidate => `${candidate.system}|${candidate.code}` === query.code)
  const localText = native ? getLocalTextAndIntDisplay(native).localText : undefined
  return [view.title, localText ?? '', ...codes.flatMap(candidate => [candidate.code, candidate.display])]
    .some(value => comparable(value).includes(comparable(query.text)))
}

const searchableProperties = ['code', 'type', 'category', 'medicationCodeableConcept', 'vaccineCode', 'deviceType'] as const
const searchableClaims = new Set(['code', 'type', 'category', 'medication', 'vaccine-code', 'target-disease', 'device-type'])

function resourceCodes(
  view: ClinicalSectionView['resources'][number],
  native: ClinicalResourceEntryLike['resource'],
): ClinicalTerminologyCandidate[] {
  const vaccination = native as (ClinicalResourceEntryLike['resource'] & Readonly<{
    protocolApplied?: readonly Readonly<{ targetDisease?: readonly unknown[] }>[]
  }>) | undefined
  const targetDiseases = vaccination?.resourceType === 'Immunization' && Array.isArray(vaccination.protocolApplied)
    ? vaccination.protocolApplied.flatMap(protocol => protocol?.targetDisease ?? []) : []
  const concepts = [...searchableProperties.flatMap(property => native?.[property] ?? []), ...targetDiseases]
  const nativeCodes = concepts.flatMap(concept => {
    const codings = (concept as { coding?: unknown } | undefined)?.coding
    if (!Array.isArray(codings)) return []
    return codings.flatMap(value => {
      const row = value as { system?: unknown; code?: unknown; display?: unknown } | undefined
      if (typeof row?.system !== 'string' || typeof row.code !== 'string') return []
      return [{ system: row.system, code: row.code, display: typeof row.display === 'string' ? row.display : view.title }]
    })
  })
  const claimCodes = view.fields.flatMap(field => {
    if (!searchableClaims.has(field.parameter) || typeof field.value !== 'string') return []
    return field.value.split(',').flatMap(value => {
      const [system, code] = value.split('|')
      return system && code ? [{ system, code, display: view.title }] : []
    })
  })
  return [...claimCodes, ...nativeCodes]
}

const collectionClinicalTypes: ReadonlySet<string> = new Set(Object.values(FhirIpsClinicalArtifactTypes))

/** Presentation groups only: no Composition, LOINC section code or section mutation is inferred. */
function collectionResourceGroups(
  entries: readonly ClinicalResourceEntryLike[],
  options: ClinicalResourceDisplayOptions,
  resourceTypeLabel?: (resourceType: string) => string,
): ClinicalSectionView[] {
  const groups = new Map<string, ClinicalSectionView>()
  for (const entry of entries) {
    const resourceType = entry.resource?.resourceType
    if (!resourceType || !collectionClinicalTypes.has(resourceType)) continue
    let group = groups.get(resourceType)
    if (!group) {
      group = { title: resourceTypeLabel?.(resourceType) ?? resourceType, resources: [], unresolvedReferences: [] }
      groups.set(resourceType, group)
    }
    group.resources.push(toClinicalResourceCardView(entry, options))
  }
  return [...groups.values()]
}

function uniqueOptions(options: readonly Readonly<{ id: string; label: string }>[]): readonly Readonly<{ id: string; label: string }>[] {
  return [...new Map(options.map((option) => [option.id, option])).values()]
}

function observationComponentDetails(resource: unknown): readonly Readonly<{ label: string; value: string; unit?: string }>[] | undefined {
  const candidate = resource as Readonly<{ resourceType?: string; component?: readonly unknown[] }> | undefined
  if (candidate?.resourceType !== 'Observation' || !Array.isArray(candidate.component)) return undefined
  const details = candidate.component.flatMap((value) => {
    const component = value as Readonly<{
      code?: Readonly<{ text?: string; coding?: readonly Readonly<{ display?: string }>[] }>
      valueQuantity?: Readonly<{ value?: number; unit?: string }>
    }>
    const label = component.code?.text ?? component.code?.coding?.find((coding) => coding.display)?.display
    const quantity = component.valueQuantity
    if (!label || !Number.isFinite(quantity?.value)) return []
    return [{ label, value: String(quantity!.value), ...(quantity?.unit ? { unit: quantity.unit } : {}) }]
  })
  return details.length ? details : undefined
}
