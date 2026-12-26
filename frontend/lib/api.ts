import { createClient } from "@aws-amplifygen3/backend-client-js";
import { readCsv, type Upload, type Row } from "./books";

let client: ReturnType<typeof createClient<any>> | undefined;
export function backend() {
  const url = process.env.AMPLIFY_BACKEND_URL;
  const key = process.env.AMPLIFY_BACKEND_PUBLISHABLE_KEY;
  if (!url || !key || (process.env.NODE_ENV === "production" && new URL(url).protocol !== "https:")) throw Error("Amplify backend is unavailable.");
  return client ??= createClient(url,key);
}

export type Business = {owner_id:string; name:string; kind:string};

export async function workspace() {
  const { data, error } = await backend().from("restaurants").select("*").maybeSingle();
  if (error) throw Error("Could not load your business.");
  return data as Business | null;
}

export async function entries(owner:string) {
  const all:Row[] = [];
  for (;;) {
    const {data,error} = await backend().from("entries").select("id,posted,vendor,description,cents,category,confidence")
      .eq("owner_id",owner).order("posted",{ascending:false}).order("id").range(all.length,all.length+499);
    if (error) throw Error("Could not load your transactions.");
    if (!data.length) return all;
    all.push(...data as Row[]);
  }
}

export async function upload(owner:string,input:Upload) {
  const items = readCsv(input);
  const digest = await crypto.subtle.digest("SHA-256",new TextEncoder().encode(input.csv.trim().replaceAll("\r\n","\n")));
  const batch = Array.from(new Uint8Array(digest),n=>n.toString(16).padStart(2,"0")).join("");
  const {error} = await backend().from("entries").insert(items.map((item,line)=>({...item,line,batch,owner_id:owner})));
  if (error?.code === "23505" || error?.code === "WRITE_CONFLICT") {
    throw Error("This statement was already imported or conflicts with existing rows. No rows were added.");
  }
  if (error) throw Error("Could not save the statement. Check your connection and file contents.");
  return items.map(item=>item.posted.slice(0,7)).sort().at(-1)!;
}
