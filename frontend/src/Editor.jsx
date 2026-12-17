import {useEffect,useRef,useState} from 'react'
import {basicSetup} from 'codemirror'
import {EditorView,keymap} from '@codemirror/view'
import {EditorState,Prec} from '@codemirror/state'
import {python} from '@codemirror/lang-python'
import {javascript} from '@codemirror/lang-javascript'
import {cpp} from '@codemirror/lang-cpp'
import {java} from '@codemirror/lang-java'
import {oneDark} from '@codemirror/theme-one-dark'
import {indentWithTab,indentSelection} from '@codemirror/commands'
import {indentUnit,syntaxHighlighting,HighlightStyle} from '@codemirror/language'
import {tags as t} from '@lezer/highlight'
import {lintGutter,setDiagnostics} from '@codemirror/lint'
import {api} from './api'

const colors=HighlightStyle.define([
 {tag:t.keyword,color:'#e298ff',fontWeight:'bold'},
 {tag:t.string,color:'#a8e79a'},
 {tag:t.number,color:'#ffbf71'},
 {tag:t.comment,color:'#8fa2c4',fontStyle:'italic'},
 {tag:t.function(t.variableName),color:'#76d9ff'},
 {tag:t.typeName,color:'#55e4cf'},
 {tag:t.operator,color:'#ff809a'},
 {tag:t.bracket,color:'#ffe282'}
])
function position(doc,issue){
 if(!issue.line||issue.line>doc.lines)return null
 const line=doc.line(issue.line),text=line.text
 let start=issue.word?text.indexOf(issue.word):issue.column-1
 if(start<0)start=text.search(/\S/)
 start=Math.max(0,Math.min(start,text.length-1))
 const len=issue.column||issue.word?(issue.length||text.slice(start).match(/^[\w$]+/)?.[0]?.length||1):text.length
 return {from:line.from+start,to:line.from+Math.min(text.length,start+len),severity:"error",message:issue.message}
}
const empty=[]
export default function Editor({lang,value,change,locked=false,run,issues=empty}){
 const el=useRef(),actions=useRef(),view=useRef()
 const [problems,show]=useState([]),[status,setStatus]=useState('')
 const spaces=lang==='JavaScript'?2:4
 actions.current={change,run}
 useEffect(()=>{
  const mode=({Java:java,Python:python,JavaScript:javascript})[lang]||cpp
  const v=new EditorView({parent:el.current,doc:value,extensions:[
   basicSetup,oneDark,syntaxHighlighting(colors),mode(),lintGutter(),
   indentUnit.of(' '.repeat(spaces)),EditorState.tabSize.of(spaces),
   EditorState.readOnly.of(!!locked),EditorView.editable.of(!locked),
   Prec.highest(keymap.of([indentWithTab,{key:'Mod-Enter',run:()=>{if(!locked)actions.current.run();return true}}])),
   EditorView.updateListener.of(update=>{if(update.docChanged)actions.current.change(update.state.doc.toString())})
  ]})
  view.current=v
  return ()=>v.destroy()
 },[lang,locked])
 useEffect(()=>{
  const v=view.current
  if(v.state.doc.toString()!==value)v.dispatch({changes:{from:0,to:v.state.doc.length,insert:value}})
  let active=true
  const mark=list=>{
    if(!active)return
    v.dispatch(setDiagnostics(v.state,list.map(item=>position(v.state.doc,item)).filter(Boolean)))
    show(list)
    setStatus(list.length?list.length+" issue"+(list.length>1?"s":""):"Syntax check passed")
  }
  if(issues.length){mark(issues);return}
  show([]);v.dispatch(setDiagnostics(v.state,[]))
  setStatus("Checking…")
  const timer=setTimeout(async()=>{
   try{mark((await api.diagnose(lang,value)).issues)}catch(e){if(active)setStatus(e.message)}
  },650)
  return ()=>{active=false;clearTimeout(timer)}
 },[lang,value,issues,locked])
 function jump(issue){
  const v=view.current,range=position(v.state.doc,issue)
  if(range){v.dispatch({selection:{anchor:range.from,head:range.to},scrollIntoView:true});v.focus()}
 }
 function indent(){
  const v=view.current
  v.dispatch({selection:{anchor:0,head:v.state.doc.length}})
  indentSelection(v)
  v.dispatch({selection:{anchor:v.state.doc.length}})
  v.focus()
 }
 return <div className="editor8">
  <div><b>{lang}</b><span>Ctrl + Enter · Run</span></div>
  <div ref={el}/>
  <div className="lint8"><span aria-live="polite">{status}</span>
  <button disabled={locked} onClick={indent} title="Reindent all lines">Reindent · {spaces} spaces</button></div>
  {problems.map((p,i)=><button className="issue8" key={i} onClick={()=>jump(p)}>{p.line?'Line '+p.line+(p.column?', col '+p.column:'')+' · ':''}{p.message}</button>)}
 </div>
}
