export async function api<T>(path:string,options?:RequestInit):Promise<T>{
  const response=await fetch('/api/'+path,options)
  const data=await response.json()
  if(!response.ok)throw Error(data.error||'Unable to complete the request.')
  return data as T
}
export function json(method:string,body:unknown):RequestInit{
  return {method,headers:{'content-type':'application/json'},body:JSON.stringify(body)}
}
export const message=(e:unknown)=>e instanceof Error?e.message:'Unable to complete the request.'

