import 'dotenv/config';
import {PrismaClient} from '@prisma/client';
import {PrismaPg} from '@prisma/adapter-pg';
import bcrypt from 'bcryptjs';
import {randomUUID,randomBytes} from 'node:crypto';
import {permissions} from '../../shared/domain.js';
import {createOrder,verifyPayment,transitionOrder} from '../src/orders.js';
import {transaction} from '../src/db.js';
import {businessDay} from '../src/config.js';
const db=new PrismaClient({adapter:new PrismaPg({connectionString:process.env.DATABASE_URL})});
const password=process.env.SEED_PASSWORD;
if(!password||password.length<12)throw new Error('Set SEED_PASSWORD to at least 12 characters.');
if(process.env.NODE_ENV==='production'&&(password==='DineFlow2026!'||process.env.SEED_DEMO_DATA==='true'))throw new Error('Production seed requires a unique password and no demo data.');
const names=['Burgers','Chicken Meals','Rice Meals','Pasta','Snacks & Sides','Beverages','Desserts','Combo Meals','Family Meals'];
const icons=['Sandwich','Drumstick','CookingPot','Utensils','FrenchFries','CupSoda','IceCreamBowl','Package','Users'];
const menu:[string,string,number,number,string][]=[
 ['Classic Cheeseburger','Flame-grilled beef, melty cheese, crisp lettuce & our signature sauce.',129,0,'burger'],['Double Beef Burger','Two juicy beef patties, double cheddar & caramelized onions.',189,0,'burger'],['Chicken Fillet Sandwich','Crispy chicken fillet, tangy slaw & garlic mayo in a toasted bun.',139,0,'burger'],['Smoky BBQ Burger','Chargrilled beef with sweet smoky barbecue sauce.',159,0,'burger'],
 ['Crispy Fried Chicken','Golden, juicy chicken with our secret blend of spices.',149,1,'chicken'],['2-Piece Chicken Meal','Two crispy chicken pieces, steamed rice & rich gravy.',229,1,'chicken'],['Spicy Chicken Meal','A little heat, a lot of crunch. With rice & gravy.',159,1,'chicken'],['Chicken Rice Meal','Your favorite crispy chicken with fluffy steamed rice.',139,1,'chicken'],
 ['Burger Steak Meal','Beef patties in mushroom gravy with freshly steamed rice.',119,2,'rice'],['Pork Sisig Bowl','Sizzling-style pork sisig over garlic rice.',169,2,'rice'],['Chicken Teriyaki Bowl','Tender chicken, sweet teriyaki glaze & sesame rice.',159,2,'rice'],['Garlic Rice','Fragrant garlic-fried rice, freshly tossed to order.',39,2,'rice'],
 ['Filipino-Style Spaghetti','Sweet tomato sauce, sliced hotdogs & a generous layer of cheese.',99,3,'pasta'],['Creamy Carbonara','Silky cream sauce, smoky bacon & parmesan.',139,3,'pasta'],['Chicken Baked Pasta','Oven-baked pasta with chicken & golden melted cheese.',159,3,'pasta'],
 ['French Fries','Golden, lightly salted & perfectly crispy.',59,4,'fries'],['Cheesy Fries','Our crispy fries with warm cheddar sauce.',89,4,'fries'],['Chicken Nuggets','Six golden chicken bites with your choice of dip.',109,4,'chicken'],['Onion Rings','Sweet onions in a light, crunchy golden coating.',79,4,'fries'],
 ['House Iced Tea','Freshly brewed tea with a bright hint of citrus.',49,5,'drink'],['Mango Cooler','Sweet Philippine mango blended with ice.',79,5,'drink'],['Calamansi Juice','A refreshing squeeze of local calamansi.',59,5,'drink'],['Classic Lemonade','Fresh lemon, a touch of sweetness & plenty of ice.',59,5,'drink'],
 ['Chocolate Sundae','Creamy soft serve swirled with rich chocolate.',59,6,'dessert'],['Halo-Halo Cup','A colorful Filipino favorite with shaved ice & ube.',99,6,'dessert'],['Peach Mango Pie','A golden crisp pie filled with peach & mango.',49,6,'dessert'],['Ube Soft Serve','Velvety ube soft serve in a crisp cone.',69,6,'dessert'],
 ['Burger & Fries Combo','Classic cheeseburger, regular fries & a refreshing drink.',219,7,'burger'],['Chicken & Spaghetti Combo','Crispy chicken, Filipino spaghetti & a drink.',249,7,'chicken'],['Double Burger Feast','Double beef burger, large fries & your choice of drink.',299,7,'burger'],
 ['Family Chicken Bundle','Six crispy chicken pieces, rice for four & family gravy.',699,8,'chicken'],['Barkada Burger Box','Four classic cheeseburgers & two large fries to share.',599,8,'burger'],['Family Spaghetti Tray','Our classic sweet spaghetti, made for sharing.',459,8,'pasta']
];
async function main(){
 for(const [roleId,grants] of Object.entries(permissions)){await db.role.upsert({where:{id:roleId},create:{id:roleId,name:roleId},update:{}});for(const id of new Set([...grants,'session:use'])){await db.permission.upsert({where:{id},create:{id},update:{}});await db.rolePermission.upsert({where:{roleId_permissionId:{roleId,permissionId:id}},create:{roleId,permissionId:id},update:{}});}}
 const passwordHash=await bcrypt.hash(password!,12);
 for(const [roleId,name] of [['ADMIN','Alex Rivera'],['MANAGER','Sam Santos'],['CASHIER','Jamie Cruz'],['KITCHEN','Chef Miguel']])await db.user.upsert({where:{email:`${roleId.toLowerCase()}@dineflow.local`},create:{name,email:`${roleId.toLowerCase()}@dineflow.local`,roleId,passwordHash},update:{}});
 await db.restaurantSettings.upsert({where:{id:'main'},create:{id:'main'},update:{}});
 if(await db.product.count()){console.log('Seed already present; preserved existing operational data.');return;}
 await db.kiosk.create({data:{name:'Kiosk 01',location:'Main entrance'}});
 const categories=await Promise.all(names.map((name,i)=>db.category.create({data:{name,icon:icons[i],sortOrder:i}})));
 const stations=await Promise.all(['Grill Station','Frying Station','Beverage Station','Dessert Station'].map(name=>db.kitchenStation.create({data:{name}})));
 const suppliers=await Promise.all([['Metro Fresh Foods','0917 555 0101'],['Harvest & Co.','0918 555 0202'],['Golden Pantry Supply','0919 555 0303']].map(([name,contact],i)=>db.supplier.create({data:{name,contact,email:`orders${i+1}@example.com`}})));
 const ingredientNames=['Burger Bun','Beef Patty','Cheese Slice','Lettuce','House Sauce','Chicken Piece','Steamed Rice','Cooking Oil','Spaghetti Pasta','Tomato Sauce','Hotdog','French Fries','Tea Concentrate','Sugar','Mango Puree','Calamansi Juice','Soft Serve Mix','Chocolate Syrup','Ube Mix','Pie Shell','Peach Mango Filling','Gravy','Pork Sisig','Bacon','Cream','Onion Rings','Nugget'];
 const ingredients=await Promise.all(ingredientNames.map((name,i)=>db.ingredient.create({data:{name,sku:`ING-${String(i+1).padStart(3,'0')}`,category:i<8?'Fresh':'Pantry',stock:[3,4,6,7,8,9,11,12,13,14,15,16,17,18,21,23,24].includes(i)?50000:1500,unit:[3,6,8,11,13,22,23].includes(i)?'g':[4,7,9,12,14,15,16,17,18,21,24].includes(i)?'ml':'pcs',minimum:i===2?2000:100,cost:[0,1,2,5,19,20,26].includes(i)?[1500,2800,800,4200,900,1200,800][[0,1,2,5,19,20,26].indexOf(i)]:5,supplierId:suppliers[i%3].id}})));
 for(const i of ingredients)await db.inventoryTransaction.create({data:{ingredientId:i.id,type:'STOCK_IN',quantity:i.stock,balance:i.stock,note:'Demonstration opening inventory'}});
 const groups=await Promise.all([{name:'Make it yours',minSelections:0,maxSelections:3,options:[['Extra cheese',2000,2,1],['Extra patty',5500,1,1],['Extra sauce',1000,4,15]]},{name:'Choose your drink',minSelections:1,maxSelections:1,options:[['House Iced Tea',0,12,20],['Mango Cooler',3000,14,30],['Calamansi Juice',1000,15,30]]},{name:'Rice upgrade',minSelections:0,maxSelections:1,options:[['Garlic rice',1500,6,20],['Extra rice',3000,6,150]]},{name:'Size up',minSelections:0,maxSelections:1,options:[['Large serving',2500,11,50]]}].map(async g=>db.modifierGroup.create({data:{name:g.name,minSelections:g.minSelections,maxSelections:g.maxSelections,options:{create:g.options.map(([name,price,ingredient,quantity])=>({name:String(name),price:Number(price),recipes:{create:{ingredientId:ingredients[Number(ingredient)].id,quantity:Number(quantity)}}}))}},include:{options:true}})));
 const products=[];
 for(const [i,[name,description,price,cat,image]] of menu.entries()){
  const recipe:Record<number,number>=cat===0||cat===7?{0:cat===7&&i===29?2:1,1:1,2:1,3:20,4:15}:cat===1?{5:name.startsWith('2-')?2:1,6:150,21:30}:cat===2?{6:150,...(i===8?{1:1,21:30}:i===9?{22:120}:i===10?{5:1}:{})}:cat===3?{8:120,9:80,10:1,2:1}:cat===4?{[i===17?26:i===18?25:11]:i===17?6:120}:cat===5?{[i===20?14:i===21?15:12]:30,13:10}:cat===6?{[i===25?19:16]:i===25?1:80,...(i===23?{17:20}:i===26?{18:20}:i===25?{20:1}:{})}:i===30?{5:6,6:600,21:150}:i===31?{0:4,1:4,2:4,11:300}:{8:600,9:400,10:5,2:5};
  if(cat===7){recipe[11]=100;}
  const p=await db.product.create({data:{name,description,price:price*100,categoryId:categories[cat].id,imageUrl:`/assets/${image}.jpg`,stationId:stations[cat===5?2:cat===6?3:cat===0||cat===2?0:1].id,featured:[0,4,12,27].includes(i),bestseller:[0,4,12,15,23].includes(i),isCombo:cat>=7,allergens:cat===5?'':'Contains dairy, gluten. Ask staff about other allergens.',dietary:cat===5?'Vegetarian':'',recipes:{create:Object.entries(recipe).map(([index,quantity])=>({ingredientId:ingredients[Number(index)].id,quantity}))},modifierGroups:{create:(cat===0?[0]:cat===1||cat===2?[2]:cat===4?[3]:cat===7?[0,1]:[]).map(index=>({groupId:groups[index].id}))},images:{create:{url:`/assets/${image}.jpg`,alt:name}}}});products.push(p);
 }
 for(const p of products.filter(p=>[0,7].includes(categories.findIndex(c=>c.id===p.categoryId))))await db.product.update({where:{id:p.id},data:{recommendationIds:[products[15].id,products[23].id,products[19].id]}});
 await db.promotion.create({data:{name:'A little welcome treat',code:'HELLO10',type:'PERCENT',value:1000,minimum:20000,perOrderMax:10000,maxRedemptions:500,startsAt:new Date(Date.now()-86400000),endsAt:new Date(Date.now()+90*86400000)}});
 await db.promotion.create({data:{name:'Barkada savings',code:'BARKADA50',type:'FIXED',value:5000,minimum:50000,maxRedemptions:200,startsAt:new Date(Date.now()-86400000),endsAt:new Date(Date.now()+30*86400000),categoryIds:[categories[8].id]}});
 if(process.env.SEED_DEMO_DATA!=='true'){console.log('Catalog and accounts seeded without demonstration sales.');return;}
 const cashier=await db.user.findUniqueOrThrow({where:{email:'cashier@dineflow.local'}});
 const shift=await db.cashierShift.create({data:{userId:cashier.id,openingCash:200000}});
 // Explicitly fictional historical records, persisted and included in actual-record reports.
 for(let day=13;day>=1;day--)for(let j=0;j<6;j++){
  const p=products[(day*3+j*5)%products.length];const quantity=j%3+1;const createdAt=new Date(Date.now()-day*86400000);createdAt.setUTCHours(2+j*2,j*7,0,0);const dayKey=businessDay(createdAt);const counter=await db.queueCounter.upsert({where:{day:dayKey},create:{day:dayKey,sequence:1},update:{sequence:{increment:1}}});const reference=`DEMO-${dayKey}-${counter.sequence}`;const total=p.price*quantity;
  await db.order.create({data:{reference,businessDay:dayKey,queueNumber:counter.sequence,idempotencyKey:randomUUID(),requestHash:'seed',accessHash:'inaccessible-demo-history',dining:j%2?'TAKE_OUT':'DINE_IN',status:'COMPLETED',paymentStatus:'PAID',paymentMethod:j%3?'CASH':'GCASH',subtotal:total,total,expiresAt:createdAt,createdAt,paidAt:createdAt,preparingAt:new Date(+createdAt+60000),readyAt:new Date(+createdAt+(8+j)*60000),completedAt:new Date(+createdAt+(10+j)*60000),items:{create:{productId:p.id,name:p.name,imageUrl:p.imageUrl,unitPrice:p.price,quantity,lineTotal:total,stationName:'Main kitchen',ready:true}},payments:{create:{method:j%3?'CASH':'GCASH',status:'PAID',amount:total,received:total,change:0,providerId:`seed_${randomUUID()}`,cashierId:cashier.id,createdAt}},history:{create:[{to:'PENDING_PAYMENT',createdAt},{from:'PENDING_PAYMENT',to:'QUEUED',createdAt},{from:'QUEUED',to:'PREPARING',createdAt:new Date(+createdAt+60000)},{from:'PREPARING',to:'READY',createdAt:new Date(+createdAt+600000)},{from:'READY',to:'COMPLETED',createdAt:new Date(+createdAt+720000)}]},receipt:{create:{number:`R-${reference}`,branding:{name:'DineFlow',address:'24 Mabini Street, Makati City',phone:'(02) 8123 4567',currency:'PHP'}}}}});
 }
 const actor={id:cashier.id,name:cashier.name,email:cashier.email,roleId:'ADMIN',permissions:['*'],sessionId:'seed',csrfToken:'seed'};
 for(let j=0;j<8;j++){
  const p=products[[0,4,12,15,1,8,23,19][j]];const order=await createOrder({idempotencyKey:randomUUID(),accessToken:randomBytes(32).toString('hex'),dining:j%2?'TAKE_OUT':'DINE_IN',paymentMethod:'CASH',items:[{productId:p.id,quantity:j%3+1,modifierIds:[],instructions:j===1?'Extra crispy, please':''}]});
  if(j<6){await transaction(tx=>verifyPayment(tx,order.id,cashier.id,order.total));if(j<4)await transitionOrder(order.id,'PREPARING',actor);if(j<2)await transitionOrder(order.id,'READY',actor);}
 }
 await db.auditLog.create({data:{action:'DEMO_SEED',entity:'database',details:{historicalOrders:78,note:'Fictional demonstration records. Opening inventory is the baseline after historical consumption.',shift:shift.id}}});
 console.log('Seeded 33 products, 9 categories, 27 ingredients, 4 roles, 78 historical orders and 8 live orders.');
}
main().finally(async()=>{await db.$disconnect();const {db:serviceDb}=await import('../src/db.js');await serviceDb.$disconnect();});
