import {lazy,Suspense} from "react";
const Content=lazy(()=>import("./MarkdownContent"));
export default function Markdown({children}:{children:string}){return <Suspense fallback={<p className="muted">Loading description...</p>}><Content>{children}</Content></Suspense>;}
