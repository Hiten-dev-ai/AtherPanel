import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import rehypeRaw from 'rehype-raw';
import rehypeSanitize from 'rehype-sanitize';
export default function MarkdownContent({children}:{children:string}){return <div className="markdown"><ReactMarkdown remarkPlugins={[remarkGfm]} rehypePlugins={[rehypeRaw,rehypeSanitize]} components={{a:({node,children,...props})=><a {...props} target="_blank" rel="noopener noreferrer">{children}</a>,img:({node,...props})=><img {...props} loading="lazy"/>}}>{children}</ReactMarkdown></div>;}
