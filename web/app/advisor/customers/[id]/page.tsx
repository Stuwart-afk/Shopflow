import Directory from "@/components/Directory";
export const instant=false;
export default async function Page({params}:{params:Promise<{id:string}>}){return <Directory role="advisor" kind="customers" id={(await params).id}/>}
