import Directory from "@/components/Directory";
export const instant=false;
export default async function Page({params}:{params:Promise<{id:string}>}){return <Directory role="admin" kind="customers" id={(await params).id}/>}
