import { useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  AntifraudConversationSurface,
  type AntifraudConversationMessage,
} from 'antifraud-portal-components-react/conversation-surface'
import {
  SubjectConversationContentKind,
  projectSubjectConversationChatMessages,
  type SubjectConversationChatMessage,
  type SubjectConversationEntry,
} from 'sos-data-utils-ts/subject-conversation-chat'

export type SubjectConversationChatUser = Readonly<{
  id: string
  name: string
  avatar?: string
}>

export type SubjectConversationIMessage = AntifraudConversationMessage & SubjectConversationChatMessage

/**
 * Shared SOS React Native/Web conversation adapter.
 *
 * Hosts own authorization, materialization, attachment opening and delivery.
 * This component only projects already-authorized SOS conversation entries
 * into the product-neutral Antifraud transcript and composer.
 */
export function SubjectConversationChat({
  entries,
  currentUser,
  locale,
  onSendText,
  onAttach,
  renderFhirDocument,
  renderEntryContent,
  footer,
  copy,
  composerEnabled,
}: Readonly<{
  entries: readonly SubjectConversationEntry[]
  currentUser: SubjectConversationChatUser
  locale?: string
  onSendText(text: string): void | Promise<void>
  onAttach?(): void | Promise<void>
  renderFhirDocument?(input: Readonly<{
    label: string
    bundle: Readonly<Record<string, unknown>>
    message: SubjectConversationIMessage
  }>): ReactNode
  renderEntryContent?(message: SubjectConversationIMessage): ReactNode
  footer?: ReactNode
  copy?: Readonly<{ placeholder: string; send: string }>
  composerEnabled?: boolean
}>) {
  const messages = useMemo(
    () => [...projectSubjectConversationChatMessages(entries)].map(message => {
      const content = message.subjectConversation.content
      if (content.kind !== SubjectConversationContentKind.Call) return message
      const status = callStateLabel(content.state, locale)
      return { ...message, text: `${content.label} · ${status}` }
    }) as SubjectConversationIMessage[],
    [entries, locale],
  )
  const user = useMemo(() => ({
    _id: currentUser.id,
    name: currentUser.name,
    ...(currentUser.avatar ? { avatar: currentUser.avatar } : {}),
  }), [currentUser.avatar, currentUser.id, currentUser.name])

  return <AntifraudConversationSurface<SubjectConversationIMessage>
    messages={messages}
    currentUser={user}
    onSendText={onSendText}
    {...(locale ? { locale } : {})}
    {...(onAttach ? { onAttach } : {})}
    {...(renderFhirDocument || renderEntryContent ? { renderMessageContent: (message: SubjectConversationIMessage) => {
      const content = message.subjectConversation.content
      return content.kind === SubjectConversationContentKind.FhirDocument && renderFhirDocument
        ? renderFhirDocument({ label: content.label, bundle: content.bundle, message })
        : renderEntryContent?.(message) ?? null
    } } : {})}
    {...(footer !== undefined ? { footer } : {})}
    {...(copy ? { copy } : {})}
    {...(composerEnabled !== undefined ? { composerEnabled } : {})}
  />
}

type EncounterMessageView = Readonly<{
  id: string; text: string; createdAt: string; direction: 'incoming'|'outgoing'; senderName: string
}>
type EncounterThreadView = Readonly<{canSend:boolean;messages:readonly EncounterMessageView[]}>
const emptyEncounterMessages:readonly SubjectConversationEntry[]=[]

/** Both portals provide an already-scoped BFF path. The route owns authorization and delivery. */
export function usePortalEncounterThread(
  path: string | undefined,
  request: (path:string,init?:RequestInit)=>Promise<Response>,
  currentUserId: string,
  locale?: string,
){
  const [state,setState]=useState<{path:string;thread?:EncounterThreadView;failed?:boolean}>()
  const [result,setResult]=useState<{path:string;failed:boolean}>()
  const retry=useRef<{path:string;text:string;operationId:string}|undefined>(undefined)
  const thread=state?.path===path?state?.thread:undefined
  const es=locale?.startsWith('es')
  useEffect(()=>{
    if(!path)return
    const currentPath=path
    const controller=new AbortController()
    let timer:ReturnType<typeof setTimeout>
    async function refresh(){
      try{
        const response=await request(currentPath,{signal:controller.signal,cache:'no-store'})
        if(!response.ok){
          if(response.status===403||response.status===404){
            if(!controller.signal.aborted)setState({path:currentPath})
            return
          }
          throw new Error('encounter_thread_read_failed')
        }
        const next=await response.json() as EncounterThreadView
        if(typeof next.canSend!=='boolean'||!Array.isArray(next.messages))throw new Error('encounter_thread_response_invalid')
        if(!controller.signal.aborted)setState({path:currentPath,thread:next})
      }catch{
        if(!controller.signal.aborted)setState({path:currentPath,failed:true})
      }finally{
        if(!controller.signal.aborted)timer=setTimeout(()=>void refresh(),5000)
      }
    }
    void refresh()
    return ()=>{controller.abort();clearTimeout(timer)}
  },[path,request])

  async function send(text:string){
    if(!path||!thread?.canSend)throw new Error('encounter_thread_send_forbidden')
    const previous=retry.current
    const intent=previous?.path===path&&previous.text===text?previous:{path,text,operationId:crypto.randomUUID()}
    retry.current=intent
    try{
      const response=await request(path,{method:'POST',headers:{'content-type':'application/json'},
        body:JSON.stringify({text,operationId:intent.operationId})})
      if(!response.ok)throw new Error('encounter_thread_send_failed')
      const message=await response.json() as EncounterMessageView
      if(!message.id||message.direction!=='outgoing'||message.text!==text.trim())throw new Error('encounter_thread_send_readback_invalid')
      if(retry.current===intent)retry.current=undefined
      setState(current=>current?.path===path&&current.thread
        ? {...current,thread:{...current.thread,messages:[message,...current.thread.messages.filter(item=>item.id!==message.id)]}}:current)
      setResult({path,failed:false})
    }catch(error){setResult({path,failed:true});throw error}
  }

  const entries=useMemo<readonly SubjectConversationEntry[]>(()=>thread?.messages.map(message=>({
    id:`thread:${message.id}`,createdAt:message.createdAt,direction:message.direction,
    sender:{id:message.direction==='outgoing'?currentUserId:`Encounter/participant/${message.id}`,name:message.senderName},
    content:{kind:'text',text:message.text},
  }))??emptyEncounterMessages,[thread,currentUserId])
  return {entries,send,canSend:thread?.canSend===true,loaded:state?.path===path,error:result?.path===path&&result?.failed
    ? (es?'No se pudo enviar el mensaje. Vuelve a intentarlo.':'The message could not be sent. Try again.')
    : state?.path===path&&state?.failed
      ? (es?'No se pudo cargar este hilo.':'Could not load this thread.')
      : undefined}
}

function callStateLabel(state: 'ringing' | 'received' | 'missed' | 'completed' | 'declined' | 'cancelled' | 'ended', locale?: string): string {
  const labels = locale === 'es'
    ? { ringing: 'Sonando', received: 'Recibida', missed: 'Perdida', completed: 'Completada', declined: 'Rechazada', cancelled: 'Cancelada', ended: 'Finalizada' }
    : { ringing: 'Ringing', received: 'Received', missed: 'Missed', completed: 'Completed', declined: 'Declined', cancelled: 'Cancelled', ended: 'Ended' }
  return labels[state]
}
