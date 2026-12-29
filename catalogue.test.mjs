import assert from 'node:assert/strict'
import {matches,details,metadata,parseCatalogue,suggestion,mergeMetadata} from './catalogue.js'
const piece={title:'Autumn (List C No. 12)',composer:'Rene Sample',custom:{tags:['Morning'],collections:['Homework'],grade:'Grade 1'},pinned:true}
const d=details(piece)
assert.equal(d.title,'Autumn')
assert.ok(matches(d,'auT grade 1 List C 12 René homework'))
assert.equal(matches(d,'grade 12'),false)
assert.equal(matches(d,'List A'),false)
const item={title:'Autumn',composer:'Sample',grade:1,book:'Book 4',list:'C',pieceNumber:12,
 sources:[{type:'research',note:'Catalogue',fields:['book'],url:'https://example.org/contents'}]}
const list=parseCatalogue({format:'piano-adventures/catalogue-1',pieces:[item]})
const match=suggestion(piece,list)
assert.deepEqual(match.missing,['book'])
assert.equal(match.library.sources.length,1)
assert.equal(suggestion(piece,[...list,...list]),null)
assert.equal(suggestion(piece,[{...item,composer:'Other'}]),null)
assert.equal(metadata({book:'X',sources:[{type:'research',fields:['book'],note:'bad',url:'javascript:alert(1)'}]}).sources.length,0)
const merged=mergeMetadata({...piece,library:match.library},{library:{grade:'Grade 2',book:'Other'}})
assert.equal(merged.library.sources.length,0)
assert.equal(merged.pinned,true)
assert.equal(details({...piece,...merged}).grade,'Grade 1')
console.log('Catalogue matching, evidence, search and update checks passed')
