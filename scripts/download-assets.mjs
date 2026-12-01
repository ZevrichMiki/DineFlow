import {mkdir,writeFile} from 'node:fs/promises';
const photos={burger:'photo-1568901346375-23c9450c58cd',chicken:'photo-1626645738196-c2a7c87a8f58',rice:'photo-1512058564366-18510be2db19',pasta:'photo-1473093295043-cdd812d0e601',fries:'photo-1573080496219-bb080dd4f877',drink:'photo-1556679343-c7306c1976bc',dessert:'photo-1563805042-7684c019e1cb'};
await mkdir('client/public/assets',{recursive:true});
for(const [name,id] of Object.entries(photos)){const url=`https://images.unsplash.com/${id}?auto=format&fit=crop&w=1000&q=85`;const response=await fetch(url);if(!response.ok)throw new Error(`${name}: ${response.status}`);await writeFile(`client/public/assets/${name}.jpg`,Buffer.from(await response.arrayBuffer()));console.log(`Saved ${name}.jpg`);}
