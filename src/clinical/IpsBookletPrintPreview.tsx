'use client'

import { useId, useRef, useState, type ReactNode } from 'react'

export type IpsBookletIdentity = Readonly<{
  subjectLabel: string
  cardNumber?: string
  logoSrc?: string
}>

/** Prints exactly the already-rendered, authorized records in a separate document. */
export function IpsBookletPrintPreview({ identity, es, children }: Readonly<{
  identity: IpsBookletIdentity
  es: boolean
  children: ReactNode
}>) {
  const title = es ? 'Cartilla Internacional de Salud' : 'International Health Booklet'
  const titleId = useId()
  const [open, setOpen] = useState(false)
  const [error, setError] = useState(false)
  const report = useRef<HTMLElement>(null)

  async function print() {
    const source = report.current
    if (!source) return
    const page = window.open('', '_blank')
    if (!page) {
      setError(true)
      return
    }
    setError(false)
    page.opener = null
    const doc = page.document
    doc.title = title
    doc.documentElement.lang = es ? 'es' : 'en'
    const style = doc.createElement('style')
    style.textContent = `
      @page { margin: 15mm; }
      body { font: 11pt system-ui, sans-serif; color: #132d43; }
      .uhcp-ips-booklet-header { display: flex; align-items: center; gap: 1rem; padding-bottom: 1rem; border-bottom: 1px solid #a9c8dd; }
      .uhcp-ips-booklet-header img { width: 3.5rem; height: auto; }
      h2, h3, p { margin-block: .35rem; }
      h3 { break-after: avoid; }
      article { padding: .65rem; margin-block: .4rem; border: 1px solid #a9c8dd; border-radius: .55rem; break-inside: avoid; }
      .uhcp-clinical-title { font-weight: 700; }
    `
    doc.head.append(style)
    doc.body.replaceChildren(doc.importNode(source, true))
    await Promise.allSettled(Array.from(doc.images, image => image.decode?.()))
    if (page.closed) return
    page.focus()
    page.print()
  }

  return <div className="uhcp-ips-booklet">
    <button type="button" aria-expanded={open} onClick={() => { setOpen(current => !current); setError(false) }}>
      {es ? 'Vista de impresión' : 'Print preview'}
    </button>
    {open && <>
      <section className="uhcp-ips-booklet-paper" aria-labelledby={titleId} ref={report}>
        <header className="uhcp-ips-booklet-header">
          {identity.logoSrc && <img src={identity.logoSrc} alt="" />}
          <div>
            <h2 id={titleId}>{title}</h2>
            <p>{identity.subjectLabel}</p>
            {identity.cardNumber && <p>{es ? 'Tarjeta' : 'Card'} <bdi>{identity.cardNumber}</bdi></p>}
          </div>
        </header>
        {children}
      </section>
      <button type="button" onClick={() => void print()}>
        {es ? 'Imprimir o guardar PDF' : 'Print or save PDF'}
      </button>
      {error && <p role="alert">{es ? 'Permite abrir la vista de impresión en tu navegador.' : 'Allow the print window in your browser.'}</p>}
    </>}
  </div>
}
