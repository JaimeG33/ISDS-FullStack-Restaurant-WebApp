import {test} from 'node:test'
import assert from 'node:assert/strict'
import sharp from 'sharp'
import {processImage} from '../src/menu-media.js'
import {parseCatalog} from '../../frontend/src/data/catalog.js'
test('image processing validates content, bounds, and outputs safe raster without enlargement',async()=>{
 await assert.rejects(processImage(Buffer.from('<svg></svg>')))
 await assert.rejects(processImage(new Uint8Array(10*1024*1024+1)))
 const source=await sharp({create:{width:1600,height:1000,channels:3,background:'#345678'}}).jpeg().toBuffer()
 const result=await processImage(source)
 assert.equal(result.full.info.width,1280)
 assert.equal((await sharp(result.thumb).metadata()).width,480)
 const small=await processImage(await sharp({create:{width:50,height:40,channels:3,background:'#fff'}}).png().toBuffer())
 assert.equal(small.full.info.width,50)
 assert.equal((await sharp(small.full.data).metadata()).format,'webp')
})
test('catalog selects only an explicitly approved image origin',()=>{
 const payload={formatVersion:1,catalogKey:'public_catalog',catalogVersion:'1',products:[{menuItemId:1,name:'Test',category:'Food',description:''}],variants:[],ingredients:[],recipes:[],modifications:[],images:[{imageId:1,isActive:1,assetPath:'https://media.example.com/published/test.webp'}],productImages:[{menuItemId:1,imageId:1,isPrimary:1}],uiImages:[]}
 assert.equal(parseCatalog(payload).items[0].photo,'/images/placeholder.svg')
 assert.equal(parseCatalog(payload,[],'https://media.example.com').items[0].photo,payload.images[0].assetPath)
 assert.equal(parseCatalog(payload,[],'https://elsewhere.example.com').items[0].photo,'/images/placeholder.svg')
})
