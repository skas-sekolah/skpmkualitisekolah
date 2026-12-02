// Minimum distinct PPS positions derived from the BBA8284 PPS list.
const bba8284PpsMinimum:Record<string,number>={
 '2.1.1':2,'2.1.2':2,'2.6.1':2,'3.1.1.1':2,'3.1.2.1':15,'3.1.2.2':15,'3.1.2.3':15,'3.1.2.4':15,
 '3.1.3.1':3,'3.1.4.1':3,'3.2.1.1':2,'3.2.2.1':14,'3.2.3.1':5,'3.2.4.1':12,'3.2.5.1':2,'3.2.6.1':2,'3.2.7.1':2,
 '3.3.1.1':2,'3.3.2.1':2,'3.3.3.1':2,'3.3.4.1':2,'3.3.5.1':2,'3.3.6.1':2,'3.3.6.2':2,
};
export function incompletePps(records:{aspect:string;assigneeId:string|null;pssIds?:string[]}[],schoolCode:string,year:number){
 return records.flatMap(record=>{
  const ids=[...new Set([record.assigneeId,...(record.pssIds??[])].filter((id):id is string=>!!id))];
  const expected=schoolCode==='BBA8284'&&year===2026?bba8284PpsMinimum[record.aspect]??1:1;
  return ids.length<expected?[{aspect:record.aspect,ids,expected}]:[];
 });
}
