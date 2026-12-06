import React, { useCallback, useEffect, useState } from 'react';
import { ImagePlus, Pencil, Plus, RefreshCw, Save, XCircle } from 'lucide-react';
import { supabase } from '../lib/supabase';

type Product = {
  id: string; product_code: string; name: string; category: string; tagline: string;
  short_description: string; full_description: string; image_url: string; badge: string;
  serving_size: string; features: string[]; usage: string; walk_in_price: number;
  distributor_price: number; mobile_stockist_price: number; branch_operator_price: number;
  manager_price: number; pv: number; unilevel_eligible: boolean; is_active: boolean;
  sort_order: number;
};
type Draft = Omit<Product, 'id' | 'is_active'> & { id?: string; is_active?: boolean };
const emptyDraft = (): Draft => ({
  product_code: '', name: '', category: '', tagline: '', short_description: '',
  full_description: '', image_url: '', badge: '', serving_size: '', features: [],
  usage: '', walk_in_price: 0, distributor_price: 0, mobile_stockist_price: 0,
  branch_operator_price: 0, manager_price: 0, pv: 0, unilevel_eligible: true, sort_order: 0,
});
const moneyFields = [
  ['walk_in_price','Walk-in price'], ['distributor_price','Distributor price'],
  ['mobile_stockist_price','Mobile Stockist price'], ['branch_operator_price','Branch Operator price'],
  ['manager_price','Manager price'], ['pv','Product Value (PV)'],
] as const;

export default function JpProductCatalogManagement() {
  const [rows,setRows] = useState<Product[]>([]);
  const [draft,setDraft] = useState<Draft>(emptyDraft());
  const [editing,setEditing] = useState(false);
  const [file,setFile] = useState<File|null>(null);
  const [loading,setLoading] = useState(true);
  const [saving,setSaving] = useState(false);
  const [error,setError] = useState('');
  const [notice,setNotice] = useState('');

  const load = useCallback(async () => {
    if (!supabase) { setError('Supabase is not configured.'); setLoading(false); return; }
    setLoading(true); setError('');
    const {data,error:queryError} = await supabase.from('jp_products').select('*').order('sort_order').order('name');
    if (queryError) setError(queryError.message);
    else setRows((data||[]) as Product[]);
    setLoading(false);
  },[]);
  useEffect(()=>{void load();},[load]);

  const beginEdit = (row:Product) => {
    setDraft({...row,features:row.features||[]}); setEditing(true); setFile(null); setNotice('');
    document.getElementById('jp-product-editor')?.scrollIntoView({behavior:'smooth',block:'start'});
  };
  const save = async () => {
    if (!supabase) return;
    if (!draft.product_code.trim() || !/^jp_[a-z0-9_]+$/.test(draft.product_code) || !draft.name.trim()) {
      setError('Enter a product code starting with jp_ and using lowercase letters, numbers or underscores, and a product name.'); return;
    }
    setSaving(true); setError(''); setNotice('');
    try {
      let imageUrl = draft.image_url || '';
      if (file) {
        const ext = file.name.split('.').pop()?.toLowerCase() || 'jpg';
        const path = `${draft.product_code}/${Date.now()}.${ext}`;
        const {error:uploadError} = await supabase.storage.from('jp-product-images').upload(path,file,{upsert:true,contentType:file.type});
        if (uploadError) throw uploadError;
        imageUrl = supabase.storage.from('jp-product-images').getPublicUrl(path).data.publicUrl;
      }
      const payload = {
        ...draft, product_code:draft.product_code.trim(), name:draft.name.trim(),
        image_url:imageUrl, features:Array.isArray(draft.features)?draft.features:[],
        updated_at:new Date().toISOString(),
      };
      const result = editing && draft.id
        ? await supabase.from('jp_products').update(payload).eq('id',draft.id)
        : await supabase.from('jp_products').insert(payload);
      if (result.error) throw result.error;
      setNotice('JP product saved. It is now available to the POS and public product album when active.');
      setDraft(emptyDraft()); setEditing(false); setFile(null); await load();
    } catch (e) { setError(e instanceof Error?e.message:'Unable to save JP product.'); }
    finally { setSaving(false); }
  };
  const deactivate = async (row:Product) => {
    if (!supabase || !window.confirm(`Hide ${row.name} from the POS and public album? Historical order records will remain unchanged.`)) return;
    setSaving(true); setError(''); setNotice('');
    const {error:updateError} = await supabase.from('jp_products').update({is_active:false,updated_at:new Date().toISOString()}).eq('id',row.id);
    if (updateError) setError(updateError.message);
    else {setNotice('Product hidden. Historical orders were not changed.'); await load();}
    setSaving(false);
  };

  return <div className="space-y-5">
    <section className="rounded-2xl border border-slate-200 bg-white p-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div><h2 className="text-lg font-black text-slate-900">JP Products Catalog</h2><p className="mt-1 text-sm text-slate-500">Add and edit products, photos, descriptions, PV and customer prices. Active products appear in the public album and Front Desk POS.</p></div>
        <button onClick={()=>{setDraft(emptyDraft());setEditing(false);setFile(null);}} className="inline-flex items-center gap-2 rounded-xl bg-emerald-950 px-4 py-2.5 text-sm font-bold text-white"><Plus size={16}/> Add product</button>
      </div>
      <div className="mt-4 grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Catalog products</p><p className="text-2xl font-black">{rows.length}</p></div>
        <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Active products</p><p className="text-2xl font-black">{rows.filter(x=>x.is_active).length}</p></div>
        <div className="rounded-xl bg-slate-50 p-3"><p className="text-xs text-slate-500">Hidden products</p><p className="text-2xl font-black">{rows.filter(x=>!x.is_active).length}</p></div>
      </div>
    </section>
    {error&&<div role="alert" className="rounded-xl border border-red-200 bg-red-50 p-3 text-sm text-red-800"><XCircle className="mr-2 inline" size={16}/>{error}</div>}
    {notice&&<div role="status" className="rounded-xl border border-emerald-200 bg-emerald-50 p-3 text-sm text-emerald-800">{notice}</div>}
    <section id="jp-product-editor" className="rounded-2xl border border-slate-200 bg-white p-5 space-y-4">
      <div className="flex items-center justify-between"><h3 className="font-bold">{editing?'Edit JP product':'Add JP product'}</h3><button onClick={()=>{setDraft(emptyDraft());setEditing(false);setFile(null);}} className="text-sm text-slate-500">Clear form</button></div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs font-semibold text-slate-600">Product code<input disabled={editing} value={draft.product_code} onChange={e=>setDraft(v=>({...v,product_code:e.target.value.toLowerCase().replace(/[^a-z0-9_]/g,'_')}))} placeholder="jp_product_code" className="mt-1 w-full rounded-lg border px-3 py-2 text-sm disabled:bg-slate-100"/></label>
        <label className="text-xs font-semibold text-slate-600">Product name<input value={draft.name} onChange={e=>setDraft(v=>({...v,name:e.target.value}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600">Category<input value={draft.category} onChange={e=>setDraft(v=>({...v,category:e.target.value}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600">Badge / label<input value={draft.badge} onChange={e=>setDraft(v=>({...v,badge:e.target.value}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Tagline<input value={draft.tagline} onChange={e=>setDraft(v=>({...v,tagline:e.target.value}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Short description<textarea value={draft.short_description} onChange={e=>setDraft(v=>({...v,short_description:e.target.value}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Full description<textarea value={draft.full_description} onChange={e=>setDraft(v=>({...v,full_description:e.target.value}))} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600">Serving size<input value={draft.serving_size} onChange={e=>setDraft(v=>({...v,serving_size:e.target.value}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600">Usage instructions<input value={draft.usage} onChange={e=>setDraft(v=>({...v,usage:e.target.value}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Product photo<input type="file" accept="image/jpeg,image/png,image/webp" onChange={e=>setFile(e.target.files?.[0]||null)} className="mt-1 block w-full text-sm"/></label>
        <label className="text-xs font-semibold text-slate-600 sm:col-span-2">Features (one per line)<textarea value={(draft.features||[]).join('\n')} onChange={e=>setDraft(v=>({...v,features:e.target.value.split('\n').map(x=>x.trim()).filter(Boolean)}))} rows={3} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>
        {moneyFields.map(([key,label])=><label key={key} className="text-xs font-semibold text-slate-600">{label}<input type="number" min="0" step="0.01" value={draft[key]} onChange={e=>setDraft(v=>({...v,[key]:Number(e.target.value)}))} className="mt-1 w-full rounded-lg border px-3 py-2 text-sm"/></label>)}
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.unilevel_eligible} onChange={e=>setDraft(v=>({...v,unilevel_eligible:e.target.checked}))}/> Counts as Unilevel-eligible product</label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={draft.is_active!==false} onChange={e=>setDraft(v=>({...v,is_active:e.target.checked}))}/> Active / visible</label>
      </div>
      <div className="flex flex-wrap gap-2"><button onClick={()=>void save()} disabled={saving} className="inline-flex items-center gap-2 rounded-xl bg-emerald-950 px-4 py-2.5 text-sm font-bold text-white disabled:opacity-50"><Save size={16}/>{saving?'Saving…':'Save product'}</button><button onClick={()=>{setDraft(emptyDraft());setEditing(false);setFile(null);}} className="rounded-xl border px-4 py-2.5 text-sm font-semibold">Cancel</button></div>
    </section>
    <section className="rounded-2xl border border-slate-200 bg-white">
      <div className="flex items-center justify-between border-b p-4"><h3 className="font-bold">Catalog products</h3><button onClick={()=>void load()} disabled={loading} className="inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-sm"><RefreshCw size={14} className={loading?'animate-spin':''}/> Refresh</button></div>
      <div className="divide-y">{rows.map(row=><article key={row.id} className="flex flex-wrap items-center gap-4 p-4">
        {row.image_url?<img src={row.image_url} alt="" className="h-16 w-16 rounded-xl object-cover"/>:<div className="grid h-16 w-16 place-items-center rounded-xl bg-slate-100 text-slate-400"><ImagePlus/></div>}
        <div className="min-w-0 flex-1"><p className="font-bold">{row.name} {!row.is_active&&<span className="ml-2 text-xs text-slate-400">Hidden</span>}</p><p className="text-xs text-slate-500">{row.product_code} · {row.category}</p><p className="text-xs text-slate-500">Walk-in ₱{Number(row.walk_in_price).toFixed(2)} · PV {row.pv}</p></div>
        <button onClick={()=>beginEdit(row)} className="inline-flex items-center gap-1 rounded-lg border px-3 py-2 text-sm"><Pencil size={14}/> Edit</button>
        {row.is_active&&<button disabled={saving} onClick={()=>void deactivate(row)} className="rounded-lg border border-red-200 px-3 py-2 text-sm text-red-700 disabled:opacity-50">Hide</button>}
      </article>)}{!loading&&!rows.length&&<p className="p-8 text-center text-sm text-slate-500">No JP products yet. Add your first product above.</p>}</div>
    </section>
  </div>;
}
